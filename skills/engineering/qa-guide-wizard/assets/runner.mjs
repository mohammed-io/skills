// qa-guide-wizard runner. Copy to the app's public dir and load it with
//   <script type="module" src="/qa-guide-wizard.mjs?auto"></script>
// `?auto` mounts after DOM readiness; without it, call mount() yourself.
// Plans are data only. This file is the single source of truth for the plan
// schema: encode.mjs imports validate/mapKeys/encode/decode from here.
export const VERSION = '2.1.0'
const PARAM = '_qa_plan'
const STORAGE = 'qa-guide-wizard:session'
const REPORT = 'qa-guide-wizard:report'
const MAX_BYTES = 1024 * 1024
export const MAX_URL = 7000 // full link budget; many proxies cap request lines near 8 KB

// The running plan's token: navigate actions append it so a full page load
// keeps the session's URL stable.
let activeToken = null

export const ACTIONS = [
  'click', 'type', 'fillForm', 'select', 'check', 'upload',
  'drag', 'key', 'navigate', 'assert', 'show', 'wait',
]
export const TARGET_KINDS = ['id', 'name', 'data-testid', 'text', 'contains', 'aria-label', 'role']
const STEP_KEYS = ['label', 'action', 'target', 'value', 'values', 'destination', 'file', 'expect', 'timeout', 'unchanged']
const EXPECT_KEYS = ['target', 'text', 'contains', 'visible', 'value', 'checked', 'url', 'count', 'disabled']
// Expect keys that inspect an element; an expect without any of them is URL-only.
const ELEMENT_KEYS = EXPECT_KEYS.filter((key) => key !== 'url')
const NEEDS_TARGET = new Set(['click', 'type', 'select', 'check', 'upload', 'fillForm', 'drag', 'key'])
// Actions that change something, so their expectation has to prove the change.
const isActing = (action = 'show') => !['show', 'assert', 'wait'].includes(action)

// ------------------------------------------------------------------- codecs
// Versioned codec modules: decode dispatches on the token's leading number,
// encode always emits the newest. A new version is one entry here plus
// whatever key changes it needs; older mappings stay for old tokens.
const V2_KEYS = {
  version: 'v', id: 'i', title: 'h', steps: 's', label: 'l', target: 't', action: 'a',
  expect: 'e', value: 'x', values: 'o', destination: 'd', timeout: 'w', start: 'p',
  config: 'c', delay: 'y', typingDelay: 'z', visible: 'b', checked: 'k', file: 'f',
  type: 'u', size: 'q', color: 'g', width: 'j', height: 'm',
  contains: 'n', role: 'r', url: 'U', count: 'N', disabled: 'B', 'aria-label': 'A',
  unchanged: 'K', prerequisites: 'P',
}
// v1 plans predate these keys.
const V1_KEYS = { ...V2_KEYS }
for (const key of ['width', 'height', 'contains', 'role', 'url', 'count', 'disabled', 'aria-label', 'unchanged', 'prerequisites'])
  delete V1_KEYS[key]

export const CODECS = {
  1: { keys: V1_KEYS, requireExpect: false },
  2: { keys: V2_KEYS, requireExpect: true },
}
const LATEST = 2
export const KEYS = CODECS[LATEST].keys
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

export function mapKeys(value, reverse = false, keys = KEYS) {
  if (Array.isArray(value)) return value.map((item) => mapKeys(item, reverse, keys))
  if (!value || typeof value !== 'object') return value
  const mapping = reverse
    ? Object.fromEntries(Object.entries(keys).map(([key, val]) => [val, key]))
    : keys
  return Object.fromEntries(
    Object.entries(value).map(([key, val]) => [
      mapping[key] || key,
      key === 'values' || (reverse && key === 'o') ? val : mapKeys(val, reverse, keys),
    ]),
  )
}

// ---------------------------------------------------------------- validation
const bad = (message) => {
  throw Error(message)
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
// Path-like only: no scheme, no protocol-relative `//host`, no backslashes.
const relative = (v) =>
  typeof v === 'string' && v !== '' && !/^[a-z][a-z\d+.-]*:/i.test(v) && !v.startsWith('//') && !/[\\\u0000-\u001f]/.test(v)

function checkTarget(target, where) {
  if (!isObj(target)) bad(`${where}: target must be an object`)
  const entries = Object.entries(target)
  if (entries.length < 1 || entries.length > 2 || (entries.length === 2 && !('role' in target)))
    bad(`${where}: target takes one of ${TARGET_KINDS.join(', ')} (role may pair with one other)`)
  for (const [kind, value] of entries) {
    if (!TARGET_KINDS.includes(kind)) bad(`${where}: unsupported target kind "${kind}"`)
    if (typeof value !== 'string' || !value.trim()) bad(`${where}: ${kind} must be a non-empty string`)
  }
}

export function validate(plan, opts = {}) {
  const requireExpect = opts.requireExpect !== false
  if (
    plan?.version !== 1 ||
    typeof plan.id !== 'string' || !plan.id ||
    typeof plan.title !== 'string' || !plan.title ||
    !Array.isArray(plan.steps) || !plan.steps.length
  )
    bad('Invalid QA plan (version 1, id, title and steps required)')
  if (plan.steps.length > 200) bad('QA plan has more than 200 steps; split it')
  if (plan.start !== undefined && !relative(plan.start)) bad('plan.start must be a same-origin path like /orders')
  if (plan.prerequisites !== undefined && !(typeof plan.prerequisites === 'string' && plan.prerequisites.trim()))
    bad('plan.prerequisites must be a non-empty string')
  if (plan.config !== undefined) {
    if (!isObj(plan.config)) bad('plan.config must be an object')
    for (const key of ['delay', 'typingDelay'])
      if (plan.config[key] !== undefined && !(Number.isFinite(plan.config[key]) && plan.config[key] >= 0))
        bad(`plan.config.${key} must be a number >= 0`)
  }
  plan.steps.forEach((step, i) => {
    const at = `Step ${i + 1}`
    if (!isObj(step)) bad(`${at}: must be an object`)
    for (const key of Object.keys(step)) if (!STEP_KEYS.includes(key)) bad(`${at}: unknown key "${key}"`)
    if (typeof step.label !== 'string' || !step.label.trim()) bad(`${at}: label required`)
    // The runner panel and the PR add the numbering; a numbered label would show "1. 1. ...".
    if (/^\s*(step\s*)?\d+\s*[.):-]/i.test(step.label)) bad(`${at}: label must not start with a step number ("${step.label.slice(0, 24)}...")`)
    if (step.action !== undefined && !ACTIONS.includes(step.action)) bad(`${at}: unknown action "${step.action}"`)
    const action = step.action || 'show'
    if (step.target !== undefined) checkTarget(step.target, `${at}.target`)
    if (step.destination !== undefined) checkTarget(step.destination, `${at}.destination`)
    if (step.timeout !== undefined && !(Number.isFinite(step.timeout) && step.timeout >= 0 && step.timeout <= 60000))
      bad(`${at}: timeout must be 0-60000 ms`)
    if (NEEDS_TARGET.has(action) && !step.target) bad(`${at}: ${action} needs a target`)
    if (action === 'drag' && !step.destination) bad(`${at}: drag needs a destination`)
    if ((action === 'type' || action === 'select') && !['string', 'number'].includes(typeof step.value))
      bad(`${at}: ${action} needs a string value`)
    if (action === 'check' && step.value !== undefined && typeof step.value !== 'boolean')
      bad(`${at}: check value must be true or false`)
    if (action === 'fillForm' && !(isObj(step.values) && Object.keys(step.values).length))
      bad(`${at}: fillForm needs values`)
    if (action === 'key') {
      const keys = [].concat(step.value)
      if (!keys.length || keys.some((k) => typeof k !== 'string' || !k)) bad(`${at}: key needs a key name or list`)
    }
    if (action === 'navigate' && !relative(step.value)) bad(`${at}: navigate needs a same-origin path`)
    if (action === 'wait' && !(Number.isFinite(step.value) && step.value >= 0 && step.value <= 60000))
      bad(`${at}: wait needs a number of ms (prefer expect timeouts)`)
    const ex = step.expect
    if (ex !== undefined) {
      if (!isObj(ex) || !Object.keys(ex).length) bad(`${at}: expect must be a non-empty object`)
      for (const key of Object.keys(ex)) if (!EXPECT_KEYS.includes(key)) bad(`${at}: unknown expect key "${key}"`)
      const pickers = ['target', 'text', 'contains'].filter((k) => ex[k] !== undefined)
      if (pickers.length > 1) bad(`${at}: expect takes only one of target, text, contains`)
      if (ex.target !== undefined) checkTarget(ex.target, `${at}.expect.target`)
      for (const key of ['text', 'contains', 'url'])
        if (ex[key] !== undefined && (typeof ex[key] !== 'string' || !ex[key])) bad(`${at}: expect.${key} must be a non-empty string`)
      for (const key of ['visible', 'checked', 'disabled'])
        if (ex[key] !== undefined && typeof ex[key] !== 'boolean') bad(`${at}: expect.${key} must be a boolean`)
      if (ex.count !== undefined && !(Number.isInteger(ex.count) && ex.count >= 0)) bad(`${at}: expect.count must be an integer >= 0`)
      if (ex.count !== undefined && ['visible', 'value', 'checked', 'disabled'].some((k) => ex[k] !== undefined))
        bad(`${at}: expect.count cannot combine with visible/value/checked/disabled`)
      const needsEl = ['visible', 'value', 'checked', 'disabled', 'count'].some((k) => ex[k] !== undefined)
      if (needsEl && !pickers.length && !step.target) bad(`${at}: expect needs a target (set expect.target, text, contains or step.target)`)
    }
    if (step.unchanged !== undefined && typeof step.unchanged !== 'boolean') bad(`${at}: unchanged must be true or false`)
    // "The control I just used is visible" holds whether or not the action worked.
    if (requireExpect && ex && isActing(action) && ex.visible !== false) {
      const proof = Object.keys(ex).filter(
        (key) => key !== 'visible' && !(key === 'target' && JSON.stringify(ex.target) === JSON.stringify(step.target)),
      )
      if (!proof.length) bad(`${at}: expect proves nothing; expect new text, a URL, a value or a count`)
    }
    // A step with no expectation would pass vacuously; v1 plans predate the
    // rule and stay decodable.
    if (action === 'wait') return
    if (action === 'show') {
      if (!step.target && !ex) bad(`${at}: show needs a target or an expect`)
      return
    }
    if (!ex && requireExpect) bad(`${at}: ${action} needs an expect (an unverified step passes vacuously)`)
  })
  return plan
}

// ------------------------------------------------------------ encode/decode
export async function encode(plan) {
  const codec = CODECS[LATEST]
  const bytes = new TextEncoder().encode(JSON.stringify(mapKeys(validate(plan), false, codec.keys)))
  if (bytes.length > MAX_BYTES) throw Error('QA plan exceeds decoded size limit')
  const compressed = await new Response(
    new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw')),
  ).arrayBuffer()
  return (
    `${LATEST}.` +
    btoa(Array.from(new Uint8Array(compressed), (byte) => String.fromCharCode(byte)).join(''))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '')
  )
}
export async function decode(token) {
  const version = Number.parseInt(token, 10)
  const codec = CODECS[version]
  if (typeof token !== 'string' || !codec || !token.startsWith(`${version}.`) || token.length > MAX_BYTES)
    throw Error('Unsupported or oversized QA token')
  let bytes
  try {
    bytes = Uint8Array.from(atob(token.slice(String(version).length + 1).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
  } catch {
    throw Error('QA token is not valid base64 (truncated or edited link?)')
  }
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > MAX_BYTES) {
        await reader.cancel()
        throw Error('QA plan exceeds decoded size limit')
      }
      chunks.push(value)
    }
  } catch (error) {
    if (/size limit/.test(error.message)) throw error
    throw Error('QA token is corrupt (truncated or edited link?)')
  }
  let json
  try {
    json = JSON.parse(await new Blob(chunks).text())
  } catch {
    throw Error('QA token is corrupt (not JSON)')
  }
  return validate(mapKeys(json, true, codec.keys), { requireExpect: codec.requireExpect })
}

// ------------------------------------------------------------------ targets
const IMPLICIT = {
  button: 'button,input[type=button],input[type=submit],input[type=reset],summary',
  link: 'a[href],area[href]',
  textbox: 'input:not([type]),input[type=text],input[type=email],input[type=tel],input[type=url],input[type=password],textarea',
  searchbox: 'input[type=search]',
  spinbutton: 'input[type=number]',
  slider: 'input[type=range]',
  checkbox: 'input[type=checkbox]',
  radio: 'input[type=radio]',
  combobox: 'select:not([multiple])',
  listbox: 'select[multiple]',
  heading: 'h1,h2,h3,h4,h5,h6',
  dialog: 'dialog',
  img: 'img[alt]',
  list: 'ul,ol',
  listitem: 'li',
  table: 'table',
  row: 'tr',
  cell: 'td',
  navigation: 'nav',
  main: 'main',
  form: 'form',
}
function matchKind(el, kind, value) {
  if (kind === 'text') return norm(el.textContent) === norm(value)
  if (kind === 'contains') return norm(el.textContent).includes(norm(value))
  if (kind === 'role') {
    const explicit = el.getAttribute('role')
    return explicit ? explicit.split(/\s+/)[0] === value : el.matches(IMPLICIT[value] || ':not(*)')
  }
  return el.getAttribute(kind) === value
}
export function describeTarget(target) {
  if (!target) return ''
  return Object.entries(target)
    .map(([k, v]) =>
      k === 'id' ? '#' + v : k === 'text' ? `text "${v}"` : k === 'contains' ? `contains "${v}"` : k === 'role' ? `role=${v}` : `[${k}="${v}"]`,
    )
    .join(' ')
}
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'])
export function findAll(target, root = document) {
  const entries = Object.entries(target || {})
  if (!entries.length || entries.length > 2 || entries.some(([k]) => !TARGET_KINDS.includes(k)))
    throw Error('Target requires one of ' + TARGET_KINDS.join(', '))
  const scope = root === document ? document.body || document.documentElement : root
  let matches = [...scope.querySelectorAll('*')].filter(
    (el) => !SKIP_TAGS.has(el.tagName) && !el.closest('[data-qa-guide]') && entries.every(([k, v]) => matchKind(el, k, v)),
  )
  if (entries.some(([k]) => k === 'text' || k === 'contains'))
    matches = matches.filter((el) => !matches.some((other) => other !== el && el.contains(other)))
  return matches
}
function missing(target) {
  const error = Error('Target not found: ' + describeTarget(target))
  error.qaTarget = target
  error.qaMissing = true
  return error
}
export function findTarget(target, root = document) {
  let matches = findAll(target, root)
  if (matches.length > 1) {
    // Responsive layouts render a control twice and hide one copy; use the visible one.
    const visible = matches.filter(isVisible)
    if (visible.length) matches = visible
  }
  if (matches.length === 1) return matches[0]
  if (!matches.length) throw missing(target)
  throw Error(`Target is ambiguous (${matches.length} matches): ${describeTarget(target)}`)
}
const style = (el) => window.getComputedStyle(el)
export function isRendered(el) {
  const own = style(el).visibility
  if (own === 'hidden' || own === 'collapse') return false
  for (let node = el; node; node = node.parentElement) if (style(node).display === 'none') return false
  return true
}
export function isVisible(el) {
  if (!isRendered(el) || !el.getClientRects().length) return false
  for (let node = el; node; node = node.parentElement) if (Number(style(node).opacity) === 0) return false
  return true
}
// Why a pointer or editor cannot act on `el` now, or null if it can.
function blocked(el, { pointer = true, edit = false, render = true } = {}) {
  if (el.closest('[inert]')) return 'Target is inert'
  if (el.matches(':disabled')) return 'Target is disabled'
  if (el.closest('[aria-disabled="true"]')) return 'Target is aria-disabled'
  if (edit && el.readOnly) return 'Target is read-only'
  if (render && !isRendered(el)) return 'Target is not rendered (display:none or visibility:hidden)'
  if (!pointer) return null
  if (style(el).pointerEvents === 'none') return 'Target has pointer-events:none'
  el.scrollIntoView?.({ block: 'center', inline: 'center', behavior: 'instant' })
  const rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return 'Target has no size'
  const hit = hitTest(rect.left + rect.width / 2, rect.top + rect.height / 2)
  if (!hit) return 'Target is outside the viewport'
  if (hit === el || el.contains(hit) || [...(el.labels || [])].some((label) => label.contains(hit))) return null
  const id = hit.id ? '#' + hit.id : hit.getAttribute('data-testid') ? `[data-testid="${hit.getAttribute('data-testid')}"]` : ''
  return `Target is obstructed by <${hit.tagName.toLowerCase()}>${id}`
}
function hitTest(x, y) {
  const hosts = [...document.querySelectorAll('[data-qa-guide]')]
  const previous = hosts.map((host) => host.style.pointerEvents)
  hosts.forEach((host) => (host.style.pointerEvents = 'none'))
  try {
    return document.elementFromPoint(x, y)
  } finally {
    hosts.forEach((host, i) => (host.style.pointerEvents = previous[i]))
  }
}

// ----------------------------------------------------- nearest-match report
function dice(a, b) {
  a = a.toLowerCase()
  b = b.toLowerCase()
  if (a === b) return 1
  if (a.length < 2 || b.length < 2) return 0
  const grams = (s) => {
    const map = new Map()
    for (let i = 0; i < s.length - 1; i++) map.set(s.slice(i, i + 2), (map.get(s.slice(i, i + 2)) || 0) + 1)
    return map
  }
  const left = grams(a)
  const right = grams(b)
  let hit = 0
  for (const [gram, n] of left) hit += Math.min(n, right.get(gram) || 0)
  return (2 * hit) / (a.length + b.length - 2)
}
// Closest real values on the page for a target that was not found.
export function nearest(target, limit = 5) {
  const [kind, wanted] = Object.entries(target || {}).find(([k]) => k !== 'role') || []
  if (!wanted) return []
  const pool = new Map()
  const scope = document.body || document.documentElement
  for (const el of scope.querySelectorAll('*')) {
    if (SKIP_TAGS.has(el.tagName) || el.closest('[data-qa-guide]')) continue
    const tag = el.tagName.toLowerCase()
    if (kind === 'text' || kind === 'contains') {
      const text = norm(el.textContent)
      const leaf = !el.children.length || ['button', 'a', 'label', 'summary', 'legend', 'th'].includes(tag)
      if (leaf && text && text.length <= 80) pool.set(`${kind} "${text}" <${tag}>`, text)
    } else if (el.getAttribute(kind)) {
      pool.set(`${kind}="${el.getAttribute(kind)}" <${tag}>`, el.getAttribute(kind))
    }
  }
  return [...pool]
    .map(([label, value]) => [label, dice(value, wanted)])
    .filter(([, score]) => score >= 0.4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label]) => label)
}

// ------------------------------------------------------------------ actions
const toBool = (v) => !(v === false || v === 'false' || v === 0 || v === '0' || v === '')
function sameOrigin(value, base = location.href) {
  const url = new URL(value, base)
  if (url.origin !== location.origin) throw Error('Navigation must stay on the current origin')
  return url
}
function cleanSearch() {
  const url = new URL(location.href)
  url.searchParams.delete(PARAM)
  return url.search
}
// Some widgets ignore a synthetic click unless the pointer sequence precedes it.
function firePointerClick(el) {
  const rect = el.getBoundingClientRect()
  const init = {
    bubbles: true, cancelable: true, composed: true, view: window,
    clientX: Math.round(rect.left + rect.width / 2),
    clientY: Math.round(rect.top + rect.height / 2),
    button: 0,
  }
  const fire = (type) =>
    el.dispatchEvent(
      window.PointerEvent
        ? new window.PointerEvent(type, { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true })
        : new window.MouseEvent(type, init),
    )
  fire('pointerdown')
  fire('mousedown')
  el.focus?.({ preventScroll: true })
  for (const type of ['pointerup', 'mouseup', 'click']) fire(type)
}
function setValue(el, value) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set
  if (setter) setter.call(el, value)
  else el.value = value
  el.dispatchEvent(new window.Event('input', { bubbles: true }))
}
const isTextField = (el) =>
  el.tagName === 'TEXTAREA' ||
  (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color'].includes(el.type)) ||
  (el.isContentEditable && !('value' in el))
// Typing these char by char breaks them (sanitised partial values); set directly.
const DIRECT = new Set(['date', 'time', 'datetime-local', 'month', 'week', 'color', 'range', 'number'])
async function type(el, value, delay) {
  el.focus()
  const rich = el.isContentEditable && !('value' in el)
  const read = () => (rich ? el.textContent : el.value)
  const write = (next) => {
    if (!rich) return setValue(el, next)
    el.textContent = next
    el.dispatchEvent(new window.InputEvent('input', { bubbles: true, inputType: 'insertText' }))
  }
  if (read() !== '') write('')
  for (const character of String(value)) {
    el.dispatchEvent(new window.KeyboardEvent('keydown', { key: character, bubbles: true, cancelable: true }))
    const allowed = el.dispatchEvent(
      new window.InputEvent('beforeinput', { data: character, inputType: 'insertText', bubbles: true, cancelable: true }),
    )
    if (allowed && !(el.maxLength > -1 && read().length >= el.maxLength)) write(read() + character)
    el.dispatchEvent(new window.KeyboardEvent('keyup', { key: character, bubbles: true }))
    await sleep(delay)
  }
  el.dispatchEvent(new window.Event('change', { bubbles: true }))
}
async function fixture(spec = {}) {
  const name = spec.name || 'qa.txt'
  const mime = spec.type || 'text/plain'
  if (mime.startsWith('image/')) {
    const canvas = document.createElement('canvas')
    canvas.width = spec.width || 64
    canvas.height = spec.height || 64
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = spec.color || '#0b9068'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime))
    if (!blob) throw Error('Cannot generate image fixture')
    return new window.File([blob], name, { type: blob.type })
  }
  const size = spec.size ?? 0
  if (!Number.isInteger(size) || size < 0 || size > 20 * 1024 * 1024) throw Error('Fixture size must be 0-20 MB')
  return new window.File([new Uint8Array(size)], name, { type: mime })
}
async function upload(el, spec) {
  if (el.type !== 'file') throw Error('Target is not a file input')
  const transfer = new window.DataTransfer()
  transfer.items.add(await fixture(spec))
  el.files = transfer.files
  el.dispatchEvent(new window.Event('input', { bubbles: true }))
  el.dispatchEvent(new window.Event('change', { bubbles: true }))
}
function setChecked(el, value) {
  const want = toBool(value)
  if (el.type === 'radio' && !want) throw Error('A radio button cannot be unchecked')
  if (el.checked !== want) {
    el.focus?.({ preventScroll: true })
    el.click()
    if (el.checked !== want) throw Error('Checkbox did not change (a handler may have reverted it)')
  }
}
function choose(el, value) {
  const wanted = String(value)
  const options = [...el.options]
  const option = options.find((o) => o.value === wanted) || options.find((o) => norm(o.text) === norm(wanted))
  if (!option)
    throw Error(`Option not found: ${wanted}. Options: ${options.slice(0, 12).map((o) => o.value || norm(o.text)).join(', ')}`)
  if (option.disabled) throw Error('Option is disabled: ' + wanted)
  setValue(el, option.value)
  el.dispatchEvent(new window.Event('change', { bubbles: true }))
}
async function fillField(el, value, delay) {
  if (el.type === 'file') return upload(el, value)
  if (el.type === 'checkbox' || el.type === 'radio') return setChecked(el, value)
  if (el.tagName === 'SELECT') return choose(el, value)
  if (el.tagName === 'INPUT' && DIRECT.has(el.type)) {
    setValue(el, String(value))
    el.dispatchEvent(new window.Event('change', { bubbles: true }))
    return
  }
  if (!isTextField(el)) throw Error('Target is not a text field, select, checkbox or file input')
  return type(el, value, delay)
}
export async function fillForm(form, values, delay = 10) {
  const known = [...new Set([...form.querySelectorAll('[name]')].map((el) => el.name))]
  for (const [name, value] of Object.entries(values)) {
    const fields = [...form.querySelectorAll('[name]')].filter((el) => el.name === name)
    const radio = fields.find((el) => el.type === 'radio' && el.value === String(value))
    const field = radio || (fields.length === 1 ? fields[0] : null)
    if (!field) throw Error(`Form field missing or ambiguous: ${name}. Fields: ${known.join(', ') || 'none'}`)
    const why = blocked(field, { pointer: false, edit: true, render: field.type !== 'file' })
    if (why) throw Error(`${why}: [name="${name}"]`)
    if (radio) setChecked(radio, true)
    else await fillField(field, value, delay)
  }
}
const NO_DEFAULT = new Set(['Tab', 'Backspace', 'Delete'])
async function press(el, spec, delay) {
  const parts = spec.split('+')
  const key = parts.at(-1) === 'Space' ? ' ' : parts.at(-1)
  const options = {
    key,
    ctrlKey: parts.includes('Control'),
    metaKey: parts.includes('Meta'),
    shiftKey: parts.includes('Shift'),
    altKey: parts.includes('Alt'),
    bubbles: true,
    cancelable: true,
    composed: true,
  }
  const plain = !options.ctrlKey && !options.metaKey && !options.altKey
  if (plain && isTextField(el) && (NO_DEFAULT.has(key) || key.length === 1))
    throw Error(`Key "${spec}" has no effect through synthetic events on a text field; use type`)
  const proceed = el.dispatchEvent(new window.KeyboardEvent('keydown', options))
  if (proceed && plain) {
    const clickable = el.matches('button,input[type=button],input[type=submit],input[type=reset],a[href],summary,[role=button]')
    if (key === 'Enter') {
      if (el.tagName === 'INPUT' && el.form && !clickable && !['checkbox', 'radio', 'file'].includes(el.type)) el.form.requestSubmit()
      else if (clickable) el.click()
    }
    if (key === ' ' && (clickable || ['checkbox', 'radio'].includes(el.type))) el.click()
  }
  el.dispatchEvent(new window.KeyboardEvent('keyup', options))
  await sleep(delay)
}
async function go(value) {
  const url = sameOrigin(value)
  if (activeToken) url.searchParams.set(PARAM, activeToken)
  const here = new URL(location.href)
  const hashOnly = url.pathname === here.pathname && url.search === here.search && url.hash !== here.hash
  location.assign(url.href)
  if (hashOnly) return
  // The document unloads and the verify phase resumes on the new page. Never
  // fall through to expect() on the old DOM; give up only if nothing happens.
  await Promise.race([
    new Promise(() => {}),
    sleep(10000).then(() => {
      throw Error('Navigation did not start (blocked by beforeunload or a download?)')
    }),
  ])
}
export async function waitFor(check, timeout = 5000) {
  const started = Date.now()
  let error
  do {
    try {
      return check()
    } catch (caught) {
      error = caught
    }
    await sleep(100)
  } while (Date.now() - started < timeout)
  throw error
}
export async function perform(step, typingDelay = 10) {
  const action = step.action || 'show'
  if (action === 'wait') return sleep(Number(step.value) || 1000)
  if (action === 'assert' || action === 'show') return
  if (action === 'navigate') return go(step.value)
  const live = (target, options) =>
    waitFor(() => {
      const el = findTarget(target)
      const why = blocked(el, options)
      if (why) throw Error(`${why}: ${describeTarget(target)}`)
      return el
    }, step.timeout)
  if (action === 'click') return firePointerClick(await live(step.target, { pointer: true }))
  if (action === 'fillForm') return fillForm(await live(step.target, { pointer: false }), step.values, typingDelay)
  if (action === 'upload') return upload(await live(step.target, { pointer: false, render: false }), step.file)
  if (action === 'type' || action === 'select' || action === 'check') {
    const el = await live(step.target, { pointer: false, edit: true })
    return fillField(el, action === 'check' ? step.value ?? true : step.value, typingDelay)
  }
  if (action === 'key') {
    const el = await live(step.target, { pointer: false })
    el.focus()
    for (const key of [].concat(step.value)) await press(el, key, typingDelay)
    return
  }
  if (action === 'drag') {
    const el = await live(step.target, { pointer: false })
    const destination = await live(step.destination, { pointer: false })
    const transfer = new window.DataTransfer()
    el.dispatchEvent(new window.DragEvent('dragstart', { bubbles: true, dataTransfer: transfer }))
    for (const event of ['dragenter', 'dragover', 'drop'])
      destination.dispatchEvent(new window.DragEvent(event, { bubbles: true, cancelable: true, dataTransfer: transfer }))
    el.dispatchEvent(new window.DragEvent('dragend', { bubbles: true, dataTransfer: transfer }))
    return
  }
  throw Error('Unsupported action')
}

// -------------------------------------------------------------- expectations
export function expectTarget(step) {
  const ex = step.expect || {}
  if (ex.target) return ex.target
  if (ex.text !== undefined) return { text: ex.text }
  if (ex.contains !== undefined) return { contains: ex.contains }
  return step.target || null
}
function checkUrl(expected) {
  const url = new URL(location.href)
  url.searchParams.delete(PARAM)
  const actual = expected.includes('?') || expected.includes('#') ? url.pathname + url.search + url.hash : url.pathname
  const pattern = new RegExp('^' + expected.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$')
  if (!pattern.test(actual)) throw Error(`Expected URL ${expected}, actual ${actual}`)
}
// Throws unless the step's expectation holds right now.
function verify(step) {
  const ex = step.expect
  if (!ex) return
  if (ex.url !== undefined) checkUrl(ex.url)
  if (ex.url !== undefined && !ELEMENT_KEYS.some((key) => ex[key] !== undefined)) return
  const target = expectTarget(step)
  if (!target) return
  if (ex.count !== undefined) {
    const actual = findAll(target).filter(isVisible).length
    if (actual !== ex.count) throw Error(`Expected ${ex.count} visible ${describeTarget(target)}, found ${actual}`)
    return
  }
  if (ex.visible === false) {
    const shown = findAll(target).filter(isVisible)
    if (shown.length) throw Error('Expected target to be hidden: ' + describeTarget(target))
    return
  }
  const el = findTarget(target)
  if (!isVisible(el)) throw Error('Expected target to be visible: ' + describeTarget(target))
  if (ex.value !== undefined && el.value !== String(ex.value)) throw Error(`Expected value "${ex.value}", actual "${el.value}"`)
  const checked = el.checked ?? el.getAttribute('aria-checked') === 'true'
  if (ex.checked !== undefined && checked !== ex.checked) throw Error(`Expected checked ${ex.checked}, actual ${checked}`)
  const disabled = el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true'
  if (ex.disabled !== undefined && disabled !== ex.disabled) throw Error(`Expected disabled ${ex.disabled}, actual ${disabled}`)
}
// Sampled before an action: true means passing afterwards would prove nothing.
function provesNothing(step) {
  if (!isActing(step.action) || step.unchanged) return false
  try {
    verify(step)
    return true
  } catch {
    return false
  }
}
async function inspect(step, timeout, stale) {
  if (!step.expect) return
  await waitFor(() => verify(step), timeout)
  if (stale)
    throw Error('Proves nothing: this expectation was already true before the action. Tighten it, or mark the step "unchanged".')
}

// ------------------------------------------------------- step descriptions
const quote = (v) => JSON.stringify(typeof v === 'string' && v.length > 60 ? v.slice(0, 57) + '...' : v)
export function describeStep(step) {
  const action = step.action || 'show'
  const target = describeTarget(step.target)
  let run = action
  if (action === 'navigate') run = `navigate to ${step.value}`
  else if (action === 'wait') run = `wait ${step.value}ms`
  else if (action === 'fillForm')
    run = `fill ${target}: ${Object.entries(step.values).map(([name, value]) => `${name} = ${quote(value?.name ?? value)}`).join(', ')}`
  else if (action === 'upload') run = `upload ${step.file?.name || 'qa.txt'} (${step.file?.type || 'text/plain'}) to ${target}`
  else if (action === 'drag') run = `drag ${target} onto ${describeTarget(step.destination)}`
  else if (action === 'key') run = `press ${[].concat(step.value).join(', ')} on ${target}`
  else if (action === 'check') run = `${toBool(step.value ?? true) ? 'check' : 'uncheck'} ${target}`
  else if (['type', 'select'].includes(action)) run = `${action} ${quote(step.value)} into ${target}`
  else if (target) run = `${action} ${target}`
  const ex = step.expect
  const parts = []
  if (ex) {
    const target = describeTarget(expectTarget(step))
    if (ex.count !== undefined) parts.push(`${ex.count} × ${target}`)
    else if (target && (ex.target || ex.text !== undefined || ex.contains !== undefined || ex.visible !== undefined || !step.target))
      parts.push(`${target} ${ex.visible === false ? 'hidden' : 'visible'}`)
    if (ex.value !== undefined) parts.push(`value ${quote(ex.value)}`)
    if (ex.checked !== undefined) parts.push(ex.checked ? 'checked' : 'unchecked')
    if (ex.disabled !== undefined) parts.push(ex.disabled ? 'disabled' : 'enabled')
    if (ex.url !== undefined) parts.push(`URL ${ex.url}`)
  }
  return { run, expect: parts.join(' · ') || (action === 'show' ? 'target is present' : '') }
}

// --------------------------------------------------------------------- DOM
// Explicit elements only: plan strings always become text nodes.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key === 'signal' || value == null || value === false) continue
    if (key.startsWith('@')) el.addEventListener(key.slice(1), value, { signal: props.signal })
    else if (key === 'className') el.className = value
    else if (key === 'style') Object.assign(el.style, value)
    else if (['href', 'src', 'action', 'formaction'].includes(key) && /^(javascript|data):/i.test(String(value).replace(/\s/g, ''))) continue
    else el.setAttribute(key, value === true ? '' : String(value))
  }
  el.append(...children.filter((c) => c != null && c !== false).map((c) => (c instanceof window.Node ? c : document.createTextNode(String(c)))))
  return el
}
const SVG_NS = 'http://www.w3.org/2000/svg'
const ICONS = {
  play: [{ d: 'M3.2 1.9v8.2c0 .63.7 1.01 1.23.67l6.2-4.1a.8.8 0 0 0 0-1.34l-6.2-4.1a.8.8 0 0 0-1.23.67Z', fill: true }],
  pause: [{ d: 'M3.2 1.5h1.6v9H3.2zM7.2 1.5h1.6v9H7.2z', fill: true }],
  min: [{ d: 'M2.5 6.5h7' }],
  max: [{ d: 'M3 7.5 6 4.5l3 3' }],
  close: [{ d: 'M3 3l6 6M9 3 3 9' }],
}
function icon(name) {
  const svg = document.createElementNS(SVG_NS, 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 12 12', width: '12', height: '12', 'aria-hidden': 'true' })) svg.setAttribute(k, v)
  for (const spec of ICONS[name]) {
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute('d', spec.d)
    if (spec.fill) path.setAttribute('fill', 'currentColor')
    else for (const [k, v] of Object.entries({ fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) path.setAttribute(k, v)
    svg.append(path)
  }
  return svg
}

const CSS = `
:host{all:initial;color-scheme:dark;font-family:'Segoe UI','Helvetica Neue',Roboto,Arial,sans-serif;font-size:13px;line-height:1.45;color:#e7edf3;text-align:left;direction:ltr}
*{box-sizing:border-box}
::selection{background:rgb(255 191 56/.3)}
p,ol,ul,dl,dd,h3{margin:0;padding:0}
.mono,.meta,.detail,pre,textarea,input,.pillbtn,.fail p,.fail ul,.ver{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace}
section{position:relative;display:flex;flex-direction:column;width:min(344px,calc(100vw - 24px));max-height:min(520px,calc(100dvh - 24px));overflow:hidden;background:#12161c;border:1px solid #2b3542;border-radius:12px;box-shadow:0 1px 2px rgb(6 10 14/.28),0 8px 24px rgb(6 10 14/.3);padding-bottom:10px}
section>*{flex:none}
section>.scroll{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;padding-bottom:2px;scrollbar-width:thin;scrollbar-color:#39434f transparent}
section.min{display:block;width:auto;padding:0;overflow:visible;border-radius:999px}
.bar{display:flex;align-items:flex-start;gap:2px;padding:10px 8px 0 10px}
header{flex:1;min-width:0;display:flex;align-items:flex-start;gap:8px;cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none;border-radius:8px;padding:3px 2px}
header:active{cursor:grabbing}
header:focus-visible{outline:2px solid #ffbf38;outline-offset:2px}
.grip{flex:none;width:12px;height:18px;margin-top:1px;background-image:radial-gradient(circle,#5b6773 1.1px,transparent 1.35px);background-size:5px 5px;background-position:1px 2px}
.title{font-size:13px;font-weight:600;line-height:1.4;color:#f2f6fa;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.iconbtn{flex:none;width:28px;height:28px;min-height:28px;padding:0;display:grid;place-items:center;background:transparent;border-color:transparent;color:#8f9dab}
.iconbtn:hover:not(:disabled){background:#232b34;border-color:transparent;color:#f2f6fa}
.segs{display:flex;gap:2px;margin:10px 12px 0;height:6px}
.segs.dense{gap:1px}
.seg{flex:1;min-width:1px;border-radius:2px;background:#232c36}
.seg.ok{background:#3fb27f}.seg.bad{background:#f06a5d}.seg.skip{background:#8a7536}.seg.now{background:#ffbf38}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;margin:9px 12px 0;font-size:11px;line-height:1.2;letter-spacing:.02em;text-transform:uppercase;color:#9fadb9}
.meta .count{color:#e7edf3;font-weight:600}.meta .act{color:#ffbf38}.meta .bad{color:#f06a5d}.meta .good{color:#3fb27f}.meta .skip{color:#d0a93f}
.label{margin:8px 12px 0;font-size:13.5px;font-weight:600;line-height:1.5;color:#f2f6fa;overflow-wrap:anywhere}
.tally{margin:10px 12px 0;font-size:13.5px;font-weight:650}.tally.ok{color:#3fb27f}.tally.bad{color:#f06a5d}.tally.skip{color:#d0a93f}
.detail{margin:9px 12px 0;padding:8px 10px;display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-size:11.5px;line-height:1.5;background:#0d1116;border:1px solid #232c36;border-radius:8px}
.detail dt{padding-top:1px;font-size:10px;letter-spacing:.07em;text-transform:uppercase;color:#7f8d9a}
.detail dd{color:#c6d2dd;overflow-wrap:anywhere}
.fail{margin:9px 12px 0;padding:9px 10px;background:#2a1614;border:1px solid #6e2f2a;border-radius:8px}
.fail h3{font-size:12px;font-weight:650;line-height:1.35;color:#f5a79f}
.fail p{margin-top:5px;font-size:11.5px;line-height:1.5;color:#f3c9c4;overflow-wrap:anywhere}
.fail ul{margin-top:6px;list-style:none;font-size:11px;line-height:1.5;color:#c6d2dd;overflow-wrap:anywhere}
.fail small{display:block;margin-top:6px;font-size:11px;color:#c99a95}
nav{display:flex;flex-wrap:wrap;align-items:center;gap:6px 4px;margin:10px 12px 0;padding-top:10px;border-top:1px solid #232c36}
button{font:inherit;font-size:12.5px;font-weight:550;white-space:nowrap;color:#e7edf3;background:#1a2129;border:1px solid #2b3542;border-radius:8px;padding:7px 12px;min-height:36px;cursor:pointer;transition:background .12s ease,border-color .12s ease,color .12s ease}
button:hover:not(:disabled){background:#232b34;border-color:#465362}
button:active:not(:disabled){background:#303b47;border-color:#5b6b7b}
button:focus-visible{outline:2px solid #ffbf38;outline-offset:2px}
button:disabled{opacity:.45;cursor:not-allowed}
button.primary{background:#ffbf38;border-color:#ffbf38;color:#241b05;font-weight:650;padding-inline:16px}
button.primary:hover:not(:disabled){background:#ffd16b;border-color:#ffd16b}
button.primary:active:not(:disabled){background:#e7a91f;border-color:#e7a91f}
.transport{flex:none;width:36px;height:36px;min-height:36px;padding:0;display:grid;place-items:center;border-radius:50%;background:transparent;border-color:#465362}
.transport.on{color:#ffbf38;border-color:#9d7726;background:#30250f}
.ghost{background:transparent;border-color:transparent;color:#b9c5cf;padding-inline:8px}
.ghost:hover:not(:disabled){background:#232b34;border-color:transparent;color:#f2f6fa}
.push{margin-left:auto}
details{margin:10px 12px 0;border-top:1px solid #232c36}
summary{display:flex;align-items:center;gap:7px;padding:9px 0 2px;font-size:12px;font-weight:550;color:#aab7c4;cursor:pointer;list-style:none;user-select:none}
summary::-webkit-details-marker{display:none}
summary:before{content:'';flex:none;width:0;height:0;border-left:4.5px solid #5b6773;border-top:3.5px solid transparent;border-bottom:3.5px solid transparent;transition:transform .15s ease}
details[open]>summary:before{transform:rotate(90deg)}
summary:hover{color:#e7edf3}
summary:focus-visible{outline:2px solid #ffbf38;outline-offset:2px;border-radius:4px}
.prereq{margin:8px 12px 0;font-size:11.5px;line-height:1.5;color:#c6d2dd;overflow-wrap:anywhere}
.how{display:block;margin-top:2px;font-size:11px;line-height:1.5;color:#8f9dab;overflow-wrap:anywhere}
.steps{position:relative;margin:8px 0 2px;max-height:min(320px,40dvh);overflow:auto;overscroll-behavior:contain;list-style:none;display:grid;gap:2px;scrollbar-width:thin;scrollbar-color:#39434f transparent}
.steps li{display:grid;grid-template-columns:16px 1fr;gap:6px;padding:4px 6px;border-radius:6px;font-size:12px;line-height:1.4;color:#aab7c4}
.steps li.now{background:#1a2129;color:#f2f6fa}
.steps .t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.g{font-weight:700;text-align:center;color:#5b6773}.g.ok{color:#3fb27f}.g.bad{color:#f06a5d}.g.skip{color:#d0a93f}.g.now{color:#ffbf38}
label{display:block;margin:9px 0 0;font-size:11.5px;color:#9fadb9}
input,textarea{color:#e7edf3;background:#0d1116;border:1px solid #2b3542;border-radius:8px;padding:7px 9px;min-height:34px;max-width:100%}
input{width:86px;font-size:12px;line-height:1.2}
textarea{width:100%;margin:8px 0 6px;font-size:11.5px;line-height:1.5;resize:vertical}
input:focus-visible,textarea:focus-visible{outline:2px solid #ffbf38;outline-offset:1px;border-color:#ffbf38}
input::placeholder,textarea::placeholder{color:#5f6c79}
pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 2px;padding:10px;font-size:11px;line-height:1.6;color:#c6d2dd;background:#0d1116;border:1px solid #232c36;border-radius:8px;max-height:220px;overflow:auto}
.error{color:#f06a5d;font-size:12px;margin:2px 0 8px;overflow-wrap:anywhere}
.row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.ver{margin:10px 12px 0;font-size:10.5px;color:#667380}
.pillbtn{display:flex;align-items:center;gap:8px;min-height:36px;padding:6px 14px 6px 11px;border-radius:999px;background:#12161c;border:1px solid #2b3542;font-size:12px;font-weight:600;color:#e7edf3;cursor:grab;touch-action:none}
.dot{width:8px;height:8px;border-radius:50%;background:#ffbf38}.dot.ok{background:#3fb27f}.dot.bad{background:#f06a5d}
.mark{position:fixed;display:none;pointer-events:none;border:3px solid #ffbf38;border-radius:8px;box-shadow:0 0 0 4px rgb(255 191 56/.22),0 4px 16px rgb(6 10 14/.25);z-index:2147483646}
.mark.bad{border-color:#f06a5d;box-shadow:0 0 0 4px rgb(240 106 93/.22),0 4px 16px rgb(6 10 14/.25)}
.mark b{position:absolute;left:-3px;top:-27px;padding:2px 7px;font:600 11px/1.5 ui-monospace,'SF Mono',Menlo,Consolas,monospace;white-space:nowrap;color:#241b05;background:#ffbf38;border-radius:5px}
.mark.bad b{color:#fff;background:#f06a5d}
.mark.below b{top:auto;bottom:-27px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:reduce){button,summary:before{transition:none}}
@media (prefers-reduced-motion:no-preference){section{animation:qa-rise .16s cubic-bezier(0,0,.2,1)}@keyframes qa-rise{from{opacity:0;transform:translateY(4px)}}}
@media (forced-colors:active){section,.pillbtn,button,.detail,.fail{border-color:CanvasText}.seg{background:GrayText}.seg.now,.seg.ok{background:Highlight}.mark{border-color:Highlight}}
`

// ------------------------------------------------------------------- mount
function readState() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE) || 'null')
    if (saved) validate(saved.plan)
    return saved
  } catch {
    return null
  }
}
const fresh = (plan, token) => ({ plan, token, index: 0, phase: 'highlight', results: [], playing: false, failed: false, diag: [] })
const cleanUrl = (raw) => {
  try {
    const url = new URL(raw, location.href)
    return (url.origin === location.origin ? '' : url.origin) + url.pathname
  } catch {
    return String(raw).slice(0, 120)
  }
}
const fmt = (value) => {
  if (value instanceof Error) return value.message
  if (value && typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      /* fall through */
    }
  }
  return String(value)
}

// Records console errors, uncaught errors, rejections and failed requests.
function hookDiagnostics(note, signal) {
  const restores = []
  const wrap = (obj, key, make) => {
    if (typeof obj?.[key] !== 'function') return
    const original = obj[key]
    const wrapped = make(original)
    obj[key] = wrapped
    restores.push(() => {
      if (obj[key] === wrapped) obj[key] = original
    })
  }
  wrap(console, 'error', (original) =>
    function (...args) {
      note('console.error', args.map(fmt).join(' '))
      return original.apply(this, args)
    })
  wrap(window, 'fetch', (original) =>
    function (input, init) {
      const method = String(init?.method || input?.method || 'GET').toUpperCase()
      const where = cleanUrl(typeof input === 'string' ? input : input?.url || String(input))
      return original.apply(this, arguments).then(
        (res) => {
          if (res.status >= 400) note('http', `${res.status} ${method} ${where}`)
          return res
        },
        (error) => {
          if (error?.name !== 'AbortError') note('network', `${method} ${where}: ${error?.message}`)
          throw error
        },
      )
    })
  if (window.XMLHttpRequest) {
    const proto = window.XMLHttpRequest.prototype
    wrap(proto, 'open', (original) =>
      function (method, url) {
        this.__qa = `${String(method).toUpperCase()} ${cleanUrl(String(url))}`
        return original.apply(this, arguments)
      })
    wrap(proto, 'send', (original) =>
      function () {
        this.addEventListener('loadend', () => this.status >= 400 && note('http', `${this.status} ${this.__qa}`), { once: true })
        this.addEventListener('error', () => note('network', String(this.__qa)), { once: true })
        return original.apply(this, arguments)
      })
  }
  window.addEventListener(
    'error',
    (event) => {
      if (event.target && event.target !== window && event.target.tagName)
        note('resource', `${event.target.tagName.toLowerCase()} ${cleanUrl(event.target.src || event.target.href || '')} failed to load`)
      else note('error', `${event.message} (${cleanUrl(event.filename || '')}:${event.lineno})`)
    },
    { capture: true, signal },
  )
  window.addEventListener('unhandledrejection', (event) => note('rejection', fmt(event.reason)), { signal })
  return () => restores.forEach((restore) => restore())
}

function makeShell(signal) {
  const host = h('div', {
    'data-qa-guide': '',
    // Isolation lives in the :host rule; an inline reset would pin the font.
    style: { position: 'fixed', zIndex: '2147483647', left: '12px', top: '12px' },
  })
  const shadow = host.attachShadow({ mode: 'open' })
  // Wizard controls live outside the app's overlay and must leave it focused.
  shadow.addEventListener('pointerdown', (event) => event.stopPropagation(), { signal })
  shadow.addEventListener('mousedown', (event) => {
    if (event.target.closest('button, summary, header')) event.preventDefault()
  }, { signal })
  // adoptedStyleSheets and CSSOM styles survive strict CSP (no inline <style>)
  // and Trusted Types (no innerHTML anywhere in this file).
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(CSS)
    shadow.adoptedStyleSheets = [sheet]
  } catch {
    shadow.append(h('style', {}, CSS))
  }
  const section = h('section', { 'aria-label': 'QA guide wizard' })
  const live = h('p', { className: 'sr', role: 'status', 'aria-live': 'polite' })
  shadow.append(section, live)
  return { host, shadow, section, live, signal }
}

// Keep the host mounted: re-attach after a framework swaps <body>, and move it
// into an open modal <dialog>, which otherwise makes everything else inert.
function keepAttached(host, signal) {
  const modal = () => [...document.querySelectorAll('dialog[open]')].filter((d) => { try { return d.matches(':modal') } catch { return true } }).pop()
  let queued = 0
  const place = () => {
    queued = 0
    const parent = modal() || document.documentElement
    if (host.parentNode !== parent) parent.append(host)
  }
  const observer = new MutationObserver(() => (queued ||= requestAnimationFrame(place)))
  observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
  signal.addEventListener('abort', () => {
    observer.disconnect()
    cancelAnimationFrame(queued)
  })
  place()
}

async function showProblem(message) {
  const abort = new AbortController()
  const { signal } = abort
  const { host, section } = makeShell(signal)
  const url = new URL(location.href)
  const paste = h('textarea', { 'aria-label': 'QA token or link', placeholder: 'Paste a QA token or link', rows: 3 })
  const note = h('p', { className: 'error', role: 'alert' }, message)
  const close = () => {
    abort.abort()
    host.remove()
  }
  const load = async () => {
    try {
      let value = paste.value.trim()
      if (value.includes(PARAM + '=')) value = new URL(value).searchParams.get(PARAM)
      await decode(value)
      close()
      url.searchParams.set(PARAM, value)
      history.replaceState(history.state, '', url)
      await mount()
    } catch (error) {
      note.textContent = error.message
    }
  }
  section.append(
    h('div', { className: 'bar' }, h('header', {}, h('span', { className: 'title' }, 'QA link could not be loaded'))),
    h('div', { className: 'fail' }, h('p', {}, message)),
    h('div', { style: { margin: '9px 12px 0' } }, paste, note, h('div', { className: 'row' },
      h('button', { type: 'button', className: 'primary', '@click': load, signal }, 'Load flow'),
      h('button', {
        type: 'button', className: 'ghost', signal,
        '@click': () => {
          url.searchParams.delete(PARAM)
          history.replaceState(history.state, '', url)
          close()
        },
      }, 'Dismiss'))),
  )
  document.documentElement.append(host)
  keepAttached(host, signal)
}

export async function mount() {
  if (typeof document === 'undefined' || document.querySelector('[data-qa-guide]')) return
  const token = new URL(location.href).searchParams.get(PARAM)
  let state = readState()
  if (token && state?.token !== token) {
    try {
      state = fresh(await decode(token), token)
    } catch (error) {
      return showProblem(error.message)
    }
  }
  if (!state) return
  state.diag ||= []
  activeToken = state.token || null
  sessionStorage.setItem(STORAGE, JSON.stringify(state))
  // A fixed link lands on the plan's start page once; `started` keeps resumed
  // sessions and replays from navigating again.
  if (token && state.plan.start && !state.started) {
    // Decided exactly once per imported plan, whether or not we redirect;
    // otherwise a navigate step on step 1 would bounce back to the start page.
    state.started = true
    let start
    try {
      start = sameOrigin(state.plan.start, location.origin)
    } catch (error) {
      return showProblem(error.message)
    }
    sessionStorage.setItem(STORAGE, JSON.stringify(state))
    if (start.pathname !== location.pathname || (start.search && start.search !== cleanSearch())) {
      location.assign(start.href)
      return
    }
  }

  const abort = new AbortController()
  const signal = abort.signal
  const { host, shadow, section: panel, live } = makeShell(signal)
  const marker = h('div', { className: 'mark' }, h('b', {}))
  shadow.append(marker)

  // Keep the plan token in the URL for the whole session. Inertia/Next-style
  // pushState navigations rewrite the URL, so wrap both history writers while
  // mounted. history.state is preserved: routers keep their own data in it.
  const native = { push: history.pushState, replace: history.replaceState }
  const repin = () => {
    if (!state?.token) return
    const url = new URL(location.href)
    if (url.searchParams.get(PARAM) === state.token) return
    url.searchParams.set(PARAM, state.token)
    native.replace.call(history, history.state, '', url)
  }
  history.pushState = function (...args) {
    native.push.apply(history, args)
    repin()
  }
  history.replaceState = function (...args) {
    native.replace.apply(history, args)
    repin()
  }
  repin()

  let busy = false
  let dragging = false
  let timer
  let saveTimer
  let raf = 0
  let highlighted = null
  let lastRect = ''
  const ui = { steps: false, settings: false, paste: '', message: '' }
  const save = () => sessionStorage.setItem(STORAGE, JSON.stringify(state))
  const saveSoon = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(save, 150)
  }
  const note = (kind, message) => {
    state.diag.push({ kind, message: String(message).slice(0, 300), at: new Date().toISOString() })
    if (state.diag.length > 25) state.diag.shift()
    saveSoon()
  }
  const unhook = hookDiagnostics(note, signal)

  const steps = () => state.plan.steps
  const latest = () => {
    const map = new Map()
    for (const result of state.results) map.set(result.step, result)
    return map
  }
  const tally = () => {
    const counts = { passed: 0, failed: 0, skipped: 0 }
    for (const result of latest().values()) counts[result.status]++
    return { ...counts, pending: steps().length - counts.passed - counts.failed - counts.skipped }
  }
  const report = () => {
    const counts = tally()
    return JSON.stringify(
      {
        runner: VERSION,
        plan: state.plan.id,
        title: state.plan.title,
        at: new Date().toISOString(),
        env: {
          url: location.href,
          userAgent: navigator.userAgent,
          viewport: `${innerWidth}x${innerHeight}@${devicePixelRatio}x`,
        },
        summary: { total: steps().length, ...counts },
        totalFailures: counts.failed,
        totalSteps: steps().length,
        results: state.results.map((result) => ({ ...result, definition: steps()[result.step - 1] })),
      },
      null,
      2,
    )
  }
  const stash = () => {
    try {
      sessionStorage.setItem(REPORT, report())
    } catch {
      /* quota */
    }
  }

  function teardown() {
    clearTimeout(timer)
    clearTimeout(saveTimer)
    cancelAnimationFrame(raf)
    unhook()
    abort.abort()
    history.pushState = native.push
    history.replaceState = native.replace
    delete window.qaGuideWizard
    activeToken = null
    host.remove()
  }
  // Dismiss is the only way out. The report survives it.
  const dismiss = () => {
    stash()
    teardown()
    sessionStorage.removeItem(STORAGE)
    const url = new URL(location.href)
    url.searchParams.delete(PARAM)
    native.replace.call(history, history.state, '', url)
  }
  const restart = () => {
    clearTimeout(timer)
    state = { ...fresh(state.plan, state.token), position: state.position, min: state.min, started: true }
    save()
    let start = null
    try {
      start = state.plan.start && sameOrigin(state.plan.start, location.origin)
    } catch (error) {
      ui.message = error.message
    }
    if (start && (start.pathname !== location.pathname || (start.search && start.search !== cleanSearch()))) {
      location.assign(start.href)
      return
    }
    highlighted = null
    render()
  }
  const loadFlow = async (raw) => {
    let value = raw.trim()
    if (value.includes(PARAM + '=')) value = new URL(value).searchParams.get(PARAM)
    await decode(value)
    if (busy) throw Error('Wait for the current action to finish before loading another flow')
    teardown()
    const url = new URL(location.href)
    url.searchParams.set(PARAM, value)
    native.replace.call(history, history.state, '', url)
    await mount()
  }

  // ---- geometry
  function clamp() {
    const rect = host.getBoundingClientRect()
    host.style.left = Math.max(0, Math.min(rect.left, innerWidth - rect.width)) + 'px'
    host.style.top = Math.max(0, Math.min(rect.top, innerHeight - rect.height)) + 'px'
  }
  function mark() {
    if (!highlighted?.isConnected) {
      marker.style.display = 'none'
      return
    }
    const rect = highlighted.getBoundingClientRect()
    const step = steps()[state.index]
    marker.classList.toggle('bad', Boolean(state.failed))
    marker.classList.toggle('below', rect.top < 34)
    marker.firstChild.textContent = `Step ${state.index + 1}${step?.action ? ' · ' + step.action : ''}`
    Object.assign(marker.style, {
      display: 'block',
      left: rect.left - 5 + 'px',
      top: rect.top - 5 + 'px',
      width: rect.width + 10 + 'px',
      height: rect.height + 10 + 'px',
    })
    dodge()
  }
  // Follow targets that animate or reflow, not just scroll and resize.
  function track() {
    cancelAnimationFrame(raf)
    const tick = () => {
      if (!highlighted?.isConnected) return mark()
      const r = highlighted.getBoundingClientRect()
      const key = [r.left, r.top, r.width, r.height].join()
      if (key !== lastRect) {
        lastRect = key
        mark()
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }
  // A highlight must never hide behind the panel: on overlap, jump to the
  // corner farthest from the target, kept on-screen by clamp().
  function dodge() {
    if (dragging || marker.style.display !== 'block') return
    const panelRect = host.getBoundingClientRect()
    const markRect = marker.getBoundingClientRect()
    const clear = panelRect.right < markRect.left || markRect.right < panelRect.left || panelRect.bottom < markRect.top || markRect.bottom < panelRect.top
    if (clear) return
    const margin = 12
    const { width, height } = panelRect
    const cx = markRect.left + markRect.width / 2
    const cy = markRect.top + markRect.height / 2
    const corners = [[margin, margin], [innerWidth - width - margin, margin], [margin, innerHeight - height - margin], [innerWidth - width - margin, innerHeight - height - margin]]
    const [bx, by] = corners.reduce((best, c) => (Math.hypot(c[0] + width / 2 - cx, c[1] + height / 2 - cy) > Math.hypot(best[0] + width / 2 - cx, best[1] + height / 2 - cy) ? c : best))
    const left = Math.max(0, Math.min(bx, innerWidth - width))
    const top = Math.max(0, Math.min(by, innerHeight - height))
    if (left === host.offsetLeft && top === host.offsetTop) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    if (!reduced) host.style.transition = 'left .25s cubic-bezier(0,0,.2,1), top .25s cubic-bezier(0,0,.2,1)'
    host.style.left = left + 'px'
    host.style.top = top + 'px'
    state.position = { left, top }
    save()
    if (!reduced) host.addEventListener('transitionend', () => (host.style.transition = ''), { once: true, signal })
  }

  // ---- step machine
  function schedule() {
    clearTimeout(timer)
    if (state.playing && !busy && !state.failed && state.index < steps().length)
      timer = setTimeout(advance, state.plan.config?.delay ?? 1000)
  }
  function record(error, status = error ? 'failed' : 'passed', stage = 'highlight') {
    const n = state.index + 1
    const step = steps()[state.index]
    const earlier = [...latest().values()].find((r) => r.step !== n && r.status !== 'passed')
    const result = {
      step: n,
      label: step.label,
      status,
      error: error?.message,
      url: location.href,
      at: new Date().toISOString(),
      attempt: state.results.filter((r) => r.step === n).length + 1,
    }
    if (status === 'skipped') result.error = latest().get(n)?.error
    if (state.diag.length) result.diagnostics = state.diag.splice(0)
    if (status === 'failed') {
      if (earlier) result.afterStep = earlier.step
      else result.rootCause = true
      if (error?.qaMissing) result.candidates = nearest(error.qaTarget)
      state.failed = true
      state.playing = false
      state.phase = stage
      clearTimeout(timer)
    } else {
      state.failed = false
      state.index++
      state.phase = 'highlight'
      highlighted = null
    }
    state.results.push(result)
    save()
    stash()
    live.textContent = status === 'failed' ? `Step ${n} failed: ${error.message}` : `Step ${n} ${status}`
  }
  async function advance() {
    if (busy || state.failed || state.index >= steps().length) return
    busy = true
    clearTimeout(timer)
    const step = steps()[state.index]
    let stage = state.phase
    try {
      if (state.phase === 'highlight') {
        // step.target must exist. An assert's own target is only a courtesy
        // highlight: it may be absent (visible:false) or plural (count).
        if (step.target) highlighted = await waitFor(() => findTarget(step.target), step.timeout)
        else if (step.action === 'assert') {
          try {
            highlighted = findTarget(expectTarget(step))
          } catch {
            highlighted = null
          }
        }
        if (highlighted) {
          highlighted.scrollIntoView?.({ block: 'center', behavior: 'instant' })
          lastRect = ''
          mark()
          track()
        }
        // Baseline for a tester who performs the action by hand, then presses Check.
        state.stale = provesNothing(step)
        state.phase = 'act'
        save()
      } else {
        if (state.phase === 'act') {
          state.stale = provesNothing(step)
          // Persist before an action that may unload this document; verify after reload.
          state.phase = 'verify'
          save()
          stage = 'act'
          await perform(step, state.plan.config?.typingDelay ?? 10)
        }
        stage = 'verify'
        await inspect(step, step.timeout, state.stale)
        record()
      }
    } catch (error) {
      record(error, 'failed', stage)
    }
    busy = false
    render()
    schedule()
  }
  // The tester (or an agent) already did the action: verify without repeating it.
  const check = () => {
    if (busy || state.failed || state.phase !== 'act') return
    state.phase = 'verify'
    return advance()
  }
  const retry = () => {
    if (!state.failed) return
    state.failed = false
    save()
    render()
    advance()
  }
  const skip = () => {
    if (!state.failed) return
    record(undefined, 'skipped')
    render()
    schedule()
  }
  const togglePlay = () => {
    state.playing = !state.playing
    save()
    render()
    schedule()
  }
  const setMin = (min) => {
    state.min = min
    save()
    render()
    clamp()
  }

  window.qaGuideWizard = {
    snapshot: () => ({ ...JSON.parse(JSON.stringify(state)), busy }),
    next: () => advance(),
    check,
    pause: () => {
      state.playing = false
      clearTimeout(timer)
      save()
      render()
    },
    play: () => {
      state.playing = true
      save()
      render()
      schedule()
    },
    retry,
    skip,
    restart,
    dismiss,
    report: () => JSON.parse(report()),
  }

  // ---- view
  const btn = (label, onClick, { primary, ghost, id, extra, ...rest } = {}) =>
    h('button', { type: 'button', 'data-id': id, className: [primary && 'primary', ghost && 'ghost', extra].filter(Boolean).join(' '), '@click': onClick, signal, ...rest }, label)
  const glyph = (status) => (status === 'passed' ? ['✓', 'ok', 'passed'] : status === 'failed' ? ['✕', 'bad', 'failed'] : status === 'skipped' ? ['–', 'skip', 'skipped'] : ['•', '', 'pending'])

  function render() {
    const keep = { focus: shadow.activeElement?.getAttribute('data-id'), scroll: panel.querySelector('.scroll')?.scrollTop || 0 }
    panel.replaceChildren()
    const total = steps().length
    const step = steps()[state.index]
    const counts = tally()
    const results = latest()
    const done = !step
    const dotClass = counts.failed ? 'bad' : done && !counts.skipped ? 'ok' : ''
    panel.classList.toggle('min', Boolean(state.min))
    if (done) state.playing = false

    // One segment per step, bucketed beyond 48 so large plans never overflow.
    const per = Math.ceil(total / 48)
    const segments = []
    for (let from = 0; from < total; from += per) {
      const ids = Array.from({ length: Math.min(per, total - from) }, (_, k) => from + k)
      const statuses = ids.map((i) => results.get(i + 1)?.status)
      const cls = statuses.includes('failed') ? 'bad' : statuses.includes('skipped') ? 'skip' : !done && ids.includes(state.index) ? 'now' : statuses.every((x) => x === 'passed') ? 'ok' : ''
      segments.push(h('i', { className: 'seg ' + cls, title: `${from + 1}${ids.length > 1 ? '-' + (from + ids.length) : ''}. ${steps()[from].label}` }))
    }
    if (state.min) {
      const label = done ? (counts.failed ? `${counts.failed} failed` : 'done') : `${state.index + 1}/${total}`
      panel.append(
        h('button', {
          type: 'button', className: 'pillbtn', 'data-id': 'expand', signal,
          'aria-label': `Expand QA guide: ${state.plan.title}, ${label}`,
          title: 'Click to expand, drag to move',
          '@pointerdown': (event) => drag(event, () => setMin(false)),
          '@click': (event) => event.detail === 0 && setMin(false),
        }, h('i', { className: 'dot ' + dotClass }), label, counts.failed && !done ? ` · ${counts.failed} ✕` : ''),
      )
    } else {
      panel.append(
        h('div', { className: 'bar' },
          h('header', { '@pointerdown': (event) => drag(event), signal, tabindex: '0', title: 'Drag to move (arrow keys when focused)', '@keydown': moveWithKeys },
            h('span', { className: 'grip', 'aria-hidden': 'true' }),
            h('span', { className: 'title' }, state.plan.title)),
          btn(icon('min'), () => setMin(true), { id: 'min', extra: 'iconbtn', 'aria-label': 'Minimize', title: 'Minimize' }),
          btn(icon('close'), dismiss, { id: 'close', extra: 'iconbtn', 'aria-label': 'Dismiss', title: 'Dismiss the guide (keeps the report)' }),
        ),
        h('div', { className: 'segs' + (segments.length > 24 ? ' dense' : ''), role: 'progressbar', 'aria-label': 'Steps', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(counts.passed + counts.failed + counts.skipped), 'aria-valuetext': `${counts.passed} passed, ${counts.failed} failed of ${total}` },
          ...segments),
      )
      const meta = h('div', { className: 'meta' }, h('span', { className: 'count' }, `${Math.min(state.index + 1, total)} / ${total}`))
      if (step && !state.failed) meta.append(h('span', { className: state.phase === 'act' && step.action ? 'act' : '' }, !step.action || step.action === 'show' ? 'Show' : state.phase === 'act' ? 'Act' : 'Highlight'))
      if (counts.failed) meta.append(h('span', { className: 'bad' }, `${counts.failed} failed`))
      if (counts.skipped) meta.append(h('span', { className: 'skip' }, `${counts.skipped} skipped`))
      if (!counts.failed && !counts.skipped) meta.append(h('span', { className: 'good' }, 'no failures'))
      panel.append(meta)
      // Only this region scrolls; the header and the action buttons stay put.
      const body = h('div', { className: 'scroll' })
      panel.append(body)

      if (done) {
        body.append(h('p', { className: 'tally ' + (counts.failed ? 'bad' : counts.skipped ? 'skip' : 'ok') }, counts.failed ? `${counts.failed} of ${total} steps failed` : counts.skipped ? `Not fully verified: ${counts.passed} passed, ${counts.skipped} skipped` : `All ${total} steps passed`))
      } else {
        if (state.index === 0 && state.plan.prerequisites)
          body.append(h('p', { className: 'prereq' }, `Before you start: ${state.plan.prerequisites}`))
        body.append(h('p', { className: 'label' }, step.label))
        const description = describeStep(step)
        body.append(h('dl', { className: 'detail' },
          h('dt', {}, 'Do'), h('dd', {}, description.run),
          description.expect ? h('dt', {}, 'Expect') : null, description.expect ? h('dd', {}, description.expect) : null))
      }
      if (state.failed) {
        const failure = [...state.results].reverse().find((r) => r.step === state.index + 1)
        body.append(h('div', { className: 'fail', role: 'alert' },
          h('h3', {}, `✕ Step ${failure.step} failed · ${failure.rootCause ? 'root cause' : `may follow from step ${failure.afterStep}`}`),
          h('p', {}, failure.error),
          failure.candidates?.length ? h('ul', {}, h('small', {}, 'Nearest on this page:'), ...failure.candidates.map((c) => h('li', {}, c))) : null,
          failure.diagnostics?.length ? h('small', {}, `${failure.diagnostics.length} console/network event(s) in the report`) : null))
      }

      const nav = []
      if (state.failed) {
        nav.push(btn(state.phase === 'verify' ? 'Re-check' : 'Retry', retry, { primary: true, id: 'retry' }), btn('Skip', skip, { id: 'skip' }), btn('Restart', restart, { ghost: true, id: 'restart' }))
      } else if (!done) {
        nav.push(
          btn(icon(state.playing ? 'pause' : 'play'), togglePlay, { id: 'play', extra: 'transport' + (state.playing ? ' on' : ''), 'aria-label': state.playing ? 'Pause' : 'Autoplay', title: state.playing ? 'Pause playback' : 'Autoplay the remaining steps (stops at a failure)' }),
          btn(state.phase === 'act' ? 'Act →' : 'Next →', advance, { primary: true, id: 'next', disabled: busy }),
          ...(state.phase === 'act' && isActing(step.action)
            ? [btn('Check', check, { id: 'check', disabled: busy, title: 'I did this step myself: check the result' })]
            : []),
          btn('Restart', restart, { ghost: true, id: 'restart' }),
        )
      } else {
        nav.push(btn('Restart', restart, { primary: true, id: 'restart' }))
      }
      nav.push(btn('Copy report', async () => {
        try {
          await navigator.clipboard.writeText(report())
          live.textContent = 'Report copied'
        } catch {
          ui.settings = true
          ui.paste = report()
          render()
        }
      }, { ghost: true, id: 'copy', extra: 'push' }))
      panel.append(h('nav', {}, ...nav))

      body.append(h('details', { open: ui.steps, '@toggle': (event) => ((ui.steps = event.target.open), ui.steps && requestAnimationFrame(() => followCurrent(true))), signal },
        h('summary', {}, `Steps (${counts.passed}/${total} passed)`),
        h('ol', { className: 'steps', '@scroll': (event) => (ui.stepsScroll = event.target.scrollTop), signal }, ...steps().map((s, i) => {
          const status = results.get(i + 1)?.status
          const [mark_, cls, word] = i === state.index && !done && !status ? ['●', 'now', 'current'] : glyph(status)
          const { run, expect } = describeStep(s)
          return h('li', i === state.index && !done ? { className: 'now', 'aria-current': 'step' } : {},
            h('span', { className: 'g ' + cls }, h('span', { 'aria-hidden': 'true' }, mark_), h('span', { className: 'sr' }, word + ': ')),
            h('div', {},
              h('span', { className: 't' }, `${i + 1}. ${s.label}`),
              h('span', { className: 'how' }, `Do: ${run}`),
              expect ? h('span', { className: 'how' }, `Expect: ${expect}`) : null))
        }))))

      const delay = h('input', { type: 'number', min: '0', max: '60000', value: state.plan.config?.delay ?? 1000, '@change': (event) => configure('delay', event), signal })
      const typing = h('input', { type: 'number', min: '0', max: '1000', value: state.plan.config?.typingDelay ?? 10, '@change': (event) => configure('typingDelay', event), signal })
      const paste = h('textarea', { 'aria-label': 'Encoded QA plan', placeholder: 'Paste a QA token or link', rows: 3, '@input': (event) => (ui.paste = event.target.value), signal })
      paste.value = ui.paste
      const message = h('p', { 'aria-live': 'polite', className: 'error' }, ui.message)
      body.append(h('details', { open: ui.settings, '@toggle': (event) => (ui.settings = event.target.open), signal },
        h('summary', {}, 'Settings / load another flow'),
        h('label', {}, 'Step delay (ms) ', delay),
        h('label', {}, 'Typing delay (ms) ', typing),
        h('label', {}, 'Load another flow'),
        paste,
        h('div', { className: 'row' },
          btn('Load flow', async () => {
            try {
              ui.message = ''
              await loadFlow(paste.value)
            } catch (error) {
              ui.message = error.message
              message.textContent = error.message
            }
          }),
          btn('Dismiss', dismiss, { ghost: true })),
        message))
      if (done) body.append(h('details', {}, h('summary', {}, 'Results'), h('pre', {}, report())))
      body.append(h('p', { className: 'ver' }, `qa-guide-wizard v${VERSION}`))
    }
    const scroller = panel.querySelector('.scroll')
    if (scroller) scroller.scrollTop = keep.scroll
    followCurrent(false)
    if (keep.focus) panel.querySelector(`[data-id="${keep.focus}"]`)?.focus({ preventScroll: true })
    clamp()
    mark()
  }
  // Keep the current step visible in the steps list. Scrolls the list itself
  // (scrollIntoView would also move outer scrollers). A closed list has no layout.
  function followCurrent(force) {
    const list = panel.querySelector('.steps')
    if (!list || !list.clientHeight) return
    list.scrollTop = ui.stepsScroll || 0
    const now = list.querySelector('li.now')
    if (!now || (!force && ui.followed === state.index)) return
    if (now.offsetTop < list.scrollTop) list.scrollTop = now.offsetTop - 4
    else if (now.offsetTop + now.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = now.offsetTop + now.offsetHeight - list.clientHeight + 4
    ui.stepsScroll = list.scrollTop
    ui.followed = state.index
  }
  function configure(key, event) {
    state.plan.config ||= {}
    state.plan.config[key] = Math.max(0, Math.min(60000, Number(event.target.value) || 0))
    save()
    schedule()
  }
  function drag(event, onTap) {
    if (event.button !== 0) return
    event.preventDefault()
    dragging = true
    host.style.transition = ''
    const left = host.offsetLeft
    const top = host.offsetTop
    const x = event.clientX
    const y = event.clientY
    const target = event.currentTarget
    let moved = false
    target.setPointerCapture(event.pointerId)
    const move = (e) => {
      if (!moved && Math.hypot(e.clientX - x, e.clientY - y) < 4) return
      moved = true
      host.style.left = left + e.clientX - x + 'px'
      host.style.top = top + e.clientY - y + 'px'
      clamp()
      state.position = { left: host.offsetLeft, top: host.offsetTop }
    }
    const end = (cancelled) => () => {
      dragging = false
      target.removeEventListener('pointermove', move)
      if (moved) save()
      else if (!cancelled) onTap?.()
    }
    target.addEventListener('pointermove', move, { signal })
    target.addEventListener('pointerup', end(false), { once: true, signal })
    target.addEventListener('pointercancel', end(true), { once: true, signal })
  }
  function moveWithKeys(event) {
    const offset = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key]
    if (!offset) return
    event.preventDefault()
    host.style.left = host.offsetLeft + offset[0] + 'px'
    host.style.top = host.offsetTop + offset[1] + 'px'
    clamp()
    state.position = { left: host.offsetLeft, top: host.offsetTop }
    saveSoon()
  }

  if (state.position) {
    host.style.left = state.position.left + 'px'
    host.style.top = state.position.top + 'px'
  }
  document.documentElement.append(host)
  keepAttached(host, signal)
  if (window.ResizeObserver) {
    const resize = new ResizeObserver(() => clamp())
    resize.observe(panel)
    signal.addEventListener('abort', () => resize.disconnect())
  }
  window.addEventListener('resize', () => (clamp(), mark()), { signal })
  window.addEventListener('scroll', mark, { signal, capture: true })
  // Persist on mount so a freshly imported plan survives a full page load.
  save()
  render()
  if (state.phase === 'verify' && !state.failed && state.index < steps().length) {
    // We arrived here by an action that unloaded the previous document.
    busy = true
    const step = steps()[state.index]
    try {
      await inspect(step, step.timeout, state.stale)
      record()
    } catch (error) {
      record(error, 'failed', 'verify')
    }
    busy = false
    render()
  }
  schedule()
}

if (typeof document !== 'undefined' && new URL(import.meta.url).searchParams.has('auto')) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => mount(), { once: true })
  else mount()
}
