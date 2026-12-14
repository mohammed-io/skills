import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkQaSection } from './check.mjs'
import { encode } from './runner.mjs'

const CHECKER = join(dirname(fileURLToPath(import.meta.url)), 'check.mjs')
const PLAN = {
  version: 1, id: 't1', title: 'Flow one', start: '/orders',
  steps: [{ label: 'See the list', action: 'assert', expect: { text: 'Orders', visible: true } }],
}
const token = await encode(PLAN)
const url = `http://localhost:5173/orders?_qa_plan=${token}`
const guide = (linkLine, heading = '### Flow 1 — Orders list') =>
  ['## Summary', 'Text', '## QA', heading, 'Prerequisites: none', '', linkLine, '', '1. See the list', '## Door', 'two-way'].join('\n')
const good = guide(`[Open the QA flow](${url})`)

test('passes a flow whose link has the fixed format and decodes', async () => {
  assert.deepEqual(await checkQaSection(good), [])
  assert.deepEqual(await checkQaSection(good.replaceAll('\n', '\r\n')), [])
})

const rejected = {
  'a placeholder': guide('<flow link — to be encoded later>'),
  'no link at all': guide('Steps only'),
  'another link text': guide(`[Open QA wizard](${url})`),
  'a bare URL': guide(url),
  'a link inside other text': guide(`See [Open the QA flow](${url}) here`),
  'a URL without a token': guide('[Open the QA flow](http://localhost:5173/orders)'),
  'an edited token': guide(`[Open the QA flow](http://localhost:5173/orders?_qa_plan=${token.slice(0, -8)})`),
  'a made-up token': guide('[Open the QA flow](http://localhost:5173/orders?_qa_plan=2.abc)'),
  'a link to another page than the plan starts on': guide(`[Open the QA flow](http://localhost:5173/enquiries?_qa_plan=${token})`),
  'two links in one flow': guide(`[Open the QA flow](${url})\n[Open the QA flow](${url})`),
  'a heading in another format': guide(`[Open the QA flow](${url})`, '### Flow one'),
  'a link only inside a code fence': guide(`\`\`\`\n[Open the QA flow](${url})\n\`\`\``),
  'no QA section': '## Summary\nNothing',
  'two QA sections': `${good}\n## QA\n`,
  'a QA section with no flow': '## QA\nWritten steps',
}

for (const [name, markdown] of Object.entries(rejected)) {
  test(`rejects ${name}`, async () => {
    assert.notDeepEqual(await checkQaSection(markdown), [])
  })
}

test('rejects a published link that picks a control by its wording, and names the step', async () => {
  const worded = await encode({
    ...PLAN,
    steps: [{ label: 'Open the order', action: 'click', target: { text: 'Open' }, expect: { text: 'Order' } }],
  })
  const body = guide(`[Open the QA flow](http://localhost:5173/orders?_qa_plan=${worded})`)
  const [problem] = await checkQaSection(body)
  assert.match(problem, /add a data-testid/)
  assert.match(problem, /step 1 "Open the order"/)

  // No environment switch gets it past the check: the reason has to be in the description.
  const env = { ...process.env, QA_ALLOW_TEXT_TARGETS: '1' }
  const forced = spawnSync(process.execPath, [CHECKER, '-'], { input: body, encoding: 'utf8', env })
  assert.equal(forced.status, 1)

  const explained = body.replace('Prerequisites: none', 'Prerequisites: none\nText target: the payment widget is third-party')
  assert.deepEqual(await checkQaSection(explained), [])
  const blank = body.replace('Prerequisites: none', 'Prerequisites: none\nText target:')
  assert.notDeepEqual(await checkQaSection(blank), [])
})

test('accepts a change with no browser flow only when it says why', async () => {
  assert.deepEqual(await checkQaSection('## QA\nNo browser flow: a migration only'), [])
})

test('the command exits non-zero and names the problem', () => {
  const run = (input) => spawnSync(process.execPath, [CHECKER, '-'], { input, encoding: 'utf8' })
  const failed = run(guide('<flow link>'))
  assert.equal(failed.status, 1)
  assert.match(failed.stderr, /placeholder/)
  assert.equal(run(good).status, 0)
})
