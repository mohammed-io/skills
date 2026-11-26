import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { encode, decode, validate, findTarget, fillForm, perform, mount } from './runner.mjs'

const SESSION = 'qa-guide-wizard:session'
const GLOBALS = [
  'window', 'document', 'location', 'sessionStorage', 'history', 'AbortController',
  'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame',
]
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// jsdom has no layout; give every element a box so visibility checks can pass.
function page(html, url = 'http://localhost:3000/business/rewards') {
  const dom = new JSDOM(html, { url, pretendToBeVisual: true })
  const { Element } = dom.window
  Element.prototype.getClientRects = () => [{ width: 80, height: 20 }]
  Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 40, right: 80, bottom: 60, width: 80, height: 20 })
  // Hit-testing needs layout too: report the page's button as whatever sits at the point.
  dom.window.document.elementFromPoint = () => dom.window.document.querySelector('button')
  GLOBALS.forEach((key) => {
    globalThis[key] = typeof dom.window[key] === 'function' ? dom.window[key].bind(dom.window) : dom.window[key]
  })
  globalThis.devicePixelRatio = 1
  globalThis.innerWidth = 1024
  globalThis.innerHeight = 768
  return dom
}
const guide = () => document.querySelector('[data-qa-guide]')?.shadowRoot
const button = (label) => [...guide().querySelectorAll('button')].find((el) => el.textContent === label)
const session = () => JSON.parse(sessionStorage.getItem(SESSION))
const saveSession = (plan, extra = {}) =>
  sessionStorage.setItem(SESSION, JSON.stringify({ plan, index: 0, phase: 'highlight', results: [], playing: false, ...extra }))
const dismiss = () => button('Dismiss')?.click() ?? window.qaGuideWizard?.dismiss()

test('plans round trip through the newest codec and need an expectation per acting step', async () => {
  const plan = {
    version: 1, id: 'pr-1', title: 'Reward',
    steps: [{ label: 'Save', target: { text: 'Save' }, action: 'click', expect: { text: 'Created' } }],
  }
  const token = await encode(plan)
  assert.match(token, /^2\./)
  assert.deepEqual(await decode(token), plan)
  await assert.rejects(() => encode({ ...plan, steps: [{ label: 'Bad', action: 'eval' }] }))
  const unverified = { ...plan, steps: [{ label: 'Save', target: { text: 'Save' }, action: 'click' }] }
  await assert.rejects(() => encode(unverified), /needs an expect/)
  assert.doesNotThrow(() => validate(unverified, { requireExpect: false }))
})

test('targets reject ambiguous matches and form typing ends on the typed value', async () => {
  page('<form id="reward"><input name="name"><input name="active" type="checkbox"><select name="kind"><option>Tea</option></select></form><button>Save</button><button>Save</button>')
  assert.throws(() => findTarget({ text: 'Save' }), /ambiguous/)
  const values = []
  document.querySelector('input').addEventListener('input', (e) => values.push(e.target.value))
  await fillForm(document.querySelector('form'), { name: 'Tea', active: true, kind: 'Tea' }, 0)
  assert.equal(values.at(-1), 'Tea')
  assert.equal(document.querySelector('[name=active]').checked, true)
  await assert.rejects(() => perform({ action: 'click', target: { id: 'missing' }, timeout: 1 }, 0), /not found/)
})

test('targets resolve to the rendered element among responsive duplicates', () => {
  const dom = page('<button id="mobile" style="display:none">John D.</button><button id="desktop">John D.</button>')
  assert.equal(findTarget({ text: 'John D.' }).id, 'desktop')
  assert.equal(findTarget({ id: 'mobile' }).id, 'mobile')
  dom.window.close()
})

test('the click action replays the full pointer sequence', async () => {
  page('<button id="pointer-target">Open</button>')
  const events = []
  const target = document.getElementById('pointer-target')
  ;['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((type) =>
    target.addEventListener(type, (e) => events.push(e.type)))
  await perform({ target: { id: 'pointer-target' }, action: 'click' }, 0)
  assert.deepEqual(events, ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
})

test('a failed step can be skipped and the run finishes with the failure counted', async () => {
  page('<button id="save">Save</button>')
  saveSession({
    version: 1, id: 'failure-flow', title: 'Failures',
    steps: [
      { label: 'Missing control', target: { id: 'missing' }, action: 'click', timeout: 1, expect: { text: 'Never' } },
      { label: 'Notice save', target: { id: 'save' } },
    ],
  })
  await mount()
  button('Next →').click()
  await sleep(200)
  assert.equal(session().results[0].status, 'failed')
  assert.ok(button('Retry') && button('Skip'))
  button('Skip').click()
  assert.equal(session().results.at(-1).status, 'skipped')
  assert.equal(session().index, 1)
  dismiss()
  assert.equal(guide(), undefined)
})

test('autoplay resumes by itself when the plan is mounted on a new page load', async () => {
  page('<button id="save">Save</button><p>Created</p>')
  saveSession(
    {
      version: 1, id: 'resume', title: 'Resume', config: { delay: 0 },
      steps: [
        { label: 'See save', target: { id: 'save' } },
        { label: 'Click save', target: { id: 'save' }, action: 'click', expect: { text: 'Created', visible: true } },
      ],
    },
    { playing: true },
  )
  await mount()
  await sleep(1500)
  const { results, index } = session()
  assert.deepEqual(results.map((r) => r.status), ['passed', 'passed'])
  assert.equal(index, 2)
  assert.match(guide().textContent, /All 2 steps passed/)
  dismiss()
})

test('a step interrupted by a page load is verified on the next mount', async () => {
  page('<h1>Rewards</h1>')
  saveSession(
    {
      version: 1, id: 'reload', title: 'Reload',
      steps: [{ label: 'Open rewards', action: 'navigate', value: '/business/rewards', expect: { text: 'Rewards', visible: true } }],
    },
    { phase: 'verify' },
  )
  await mount()
  await sleep(300)
  assert.equal(session().results[0].status, 'passed')
  dismiss()
})

test('the plan token stays pinned in the URL for the whole session', async () => {
  const plan = { version: 1, id: 'pin', title: 'Pin', steps: [{ label: 'See save', target: { id: 'save' } }] }
  const token = await encode(plan)
  page('<button id="save">Save</button>', `http://localhost:3000/business/rewards?_qa_plan=${token}`)
  await mount()
  history.pushState({}, '', '/business/members')
  assert.equal(new URL(location.href).searchParams.get('_qa_plan'), token)
  dismiss()
  assert.equal(new URL(location.href).searchParams.has('_qa_plan'), false)
})
