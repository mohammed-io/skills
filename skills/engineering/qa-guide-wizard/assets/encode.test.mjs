import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkQaSection } from './check.mjs'

const ENCODER = join(dirname(fileURLToPath(import.meta.url)), 'encode.mjs')
const BASE = 'https://qa.example.test'
const ONE = {
  version: 1, id: 't1', title: 'Flow one', start: '/business/rewards',
  steps: [{ label: 'See the sheet', action: 'assert', expect: { text: 'Rewards', visible: true } }],
}
const TWO = { ...ONE, id: 't2', title: 'Flow two' }

let dir
before(() => { dir = mkdtempSync(join(tmpdir(), 'qa-encode-')) })
after(() => { rmSync(dir, { recursive: true, force: true }) })

const writePlan = (name, plan) => {
  const path = join(dir, name)
  writeFileSync(path, JSON.stringify(plan))
  return path
}
const run = (args) => spawnSync(process.execPath, [ENCODER, ...args], { encoding: 'utf8' })

/** The URL inside a printed link line; fails when the line has another form. */
const urlIn = (line) => {
  const match = /^\[Open the QA flow\]\(([^\s()]+)\)$/.exec(line)
  assert.ok(match, line)
  return match[1]
}

test('one plan prints a single link ready to paste into a pull request', async () => {
  const path = writePlan('one.json', ONE)
  const { status, stdout, stderr } = run([path, BASE])
  assert.equal(status, 0, stderr)
  const lines = stdout.trimEnd().split('\n')
  assert.equal(lines.length, 1)
  const url = urlIn(lines[0])
  assert.ok(url.startsWith(BASE + ONE.start), url)
  assert.match(url, /_qa_plan=2\./)
  const guide = `## QA\n### Flow 1 — ${ONE.title}\n${lines[0]}\n`
  assert.deepEqual(await checkQaSection(guide), [])
})

test('two plans print a title and a link on each line', () => {
  const one = writePlan('one.json', ONE)
  const two = writePlan('two.json', TWO)
  const { status, stdout, stderr } = run([one, two, BASE])
  assert.equal(status, 0, stderr)
  const parsed = stdout.trimEnd().split('\n').map((line) => line.split('\t'))
  assert.deepEqual(parsed.map(([title]) => title), [ONE.title, TWO.title])
  parsed.forEach(([, link]) => {
    const url = urlIn(link)
    assert.ok(url.startsWith(BASE + '/'), url)
    assert.match(url, /_qa_plan=2\./)
  })
})

test('a failing plan is reported but the remaining plans still encode', () => {
  const invalid = writePlan('invalid.json', {
    ...ONE, id: 'bad', title: 'Invalid flow',
    steps: [{ label: 'Click save', action: 'click', target: { text: 'Save' } }],
  })
  const valid = writePlan('valid.json', TWO)
  const { status, stdout, stderr } = run([invalid, valid, BASE])
  assert.equal(status, 1)
  assert.match(stdout, new RegExp(TWO.title))
  assert.match(stdout, /_qa_plan=2\./)
  assert.ok(stderr.includes(invalid), stderr)
  assert.match(stderr, /needs an expect/)
})
