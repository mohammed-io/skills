#!/usr/bin/env node
// Records a QA link autoplaying in a real browser: node record.mjs <link> <out.webm> [options]
//   --email E --password P   prefill the sign-in fields the plan stages
//   --login                  sign in at /sign_in first (needs --email --password), so the plan
//                            starts signed in and carries no sign-in steps
//   --submit-after N        when step N has passed, pause and click the form's submit
//                            button (the human action a plan leaves to the tester)
//   --registration           when step 1 has passed, complete the registration wizard's
//                            account and kind steps (or --submit-after N to pick the step)
//   --hold MS                keep recording MS after the run ends (default 2500)
// Exit: 0 all steps passed, 1 a step failed, 2 usage/mount error, 3 Playwright missing.
// Run from the project root so Playwright resolves from the project. CHROME_PATH picks the browser.
import { mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const argv = process.argv.slice(2)
const option = (name) => {
  const index = argv.indexOf(name)
  if (index === -1) return undefined
  const [, value] = argv.splice(index, 2)
  return value
}
const flag = (name) => {
  const index = argv.indexOf(name)
  if (index !== -1) argv.splice(index, 1)
  return index !== -1
}
const email = option('--email')
const password = option('--password')
const submitAfter = Number(option('--submit-after') || 0)
const hold = Number(option('--hold') || 2500)
const registration = flag('--registration')
const login = flag('--login')
const [link, out] = argv

if (!link || !out) {
  console.error('Usage: node record.mjs <link> <out.webm> [--email E --password P --submit-after N --registration --hold MS]')
  process.exit(2)
}

const require = createRequire(join(process.cwd(), 'noop.js'))
const chromium = ['playwright', '@playwright/test', 'playwright-core']
  .map((name) => { try { return require(name).chromium } catch {} })
  .find(Boolean)
if (!chromium) {
  console.error('Playwright not found in the project')
  process.exit(3)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const videoDir = join(tmpdir(), `qa-record-${Date.now()}`)
mkdirSync(videoDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true })
// A fresh context has no session cookies, so sign-in pages never bounce.
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  recordVideo: { dir: videoDir, size: { width: 1280, height: 800 } },
})
const page = await context.newPage()
const video = page.video()

// A navigation tears down the execution context mid-call; treat that as "not yet".
const read = (fn) => page.evaluate(fn).catch(() => undefined)
const snapshot = () => read(() => {
  const wizard = window.qaGuideWizard
  if (!wizard) return undefined
  const s = wizard.snapshot()
  return {
    busy: s.busy, failed: s.failed, index: s.index, playing: s.playing, total: s.plan.steps.length,
    results: s.results.map(({ step, status, error }) => ({ step, status, error })),
  }
})
const until = async (predicate, timeoutMs) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await predicate()
    if (value) return value
    await sleep(300)
  }
}

let state
try {
  if (login) {
    await page.goto(new URL('/sign_in', link).href, { waitUntil: 'domcontentloaded' })
    await page.locator('input[name=email]').fill(email)
    await page.locator('input[name=password]').fill(password)
    await page.locator('button[type=submit]').first().click()
    await page.waitForURL((url) => !url.pathname.startsWith('/sign_in'), { timeout: 15_000 })
  }
  await page.goto(link, { waitUntil: 'domcontentloaded' })
  if (!(await until(snapshot, 15_000))) throw Object.assign(Error('Runner never mounted'), { exit: 2 })

  const fill = async (name, value) => {
    const field = page.locator(`input[name=${name}]`)
    if (value && (await field.count())) await field.fill(value)
  }
  await fill('email', email)
  await fill('password', password)

  // What the tester does by hand while the plan waits: submit the staged form, or
  // finish the registration wizard. It runs once, as soon as step N has passed.
  const humanAction = registration
    ? async () => {
        await fill('first_name', 'QA')
        await fill('last_name', 'Video')
        await fill('password_confirmation', password || 'password11223344')
        await page.getByRole('button', { name: 'Continue' }).click()
        await page.getByRole('button', { name: /Physical place/ }).click()
        await page.getByRole('button', { name: 'Continue' }).click()
        await sleep(800)
      }
    : submitAfter
      ? async () => {
          await page.locator('button[type=submit]').first().click()
          await sleep(1500)
        }
      : undefined
  const humanAfter = submitAfter || 1

  await read(() => window.qaGuideWizard.play())

  let acted = !humanAction
  const deadline = Date.now() + 240_000
  while (Date.now() < deadline) {
    const s = await snapshot()
    if (s) {
      state = s
      const passed = s.results.filter((r) => r.status === 'passed').length
      if (!acted && passed >= humanAfter) {
        acted = true
        await read(() => window.qaGuideWizard.pause())
        await humanAction()
        // Pause cannot stop a step already in flight; if it timed out while we acted, redo it.
        await read(() => {
          const wizard = window.qaGuideWizard
          if (wizard.snapshot().failed) wizard.retry()
          wizard.play()
        })
        continue
      }
      if (!s.busy && (s.failed || s.index >= s.total)) break
    }
    await sleep(500)
  }
  await sleep(hold)
} catch (error) {
  console.error(error.message)
  process.exitCode = error.exit || 2
}

// The video file is only complete once the context closes; saveAs waits for it.
await context.close()
await video.saveAs(out)
await browser.close()
rmSync(videoDir, { recursive: true, force: true })

if (state) console.log(JSON.stringify(state, null, 2))
process.exit(process.exitCode ?? (state?.failed ? 1 : 0))
