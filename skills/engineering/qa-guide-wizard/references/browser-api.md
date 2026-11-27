# Agent access and serialization

The skill bundles the complete implementation in `assets/runner.mjs`. Its exports work directly; agents must reuse these rather than invent a second codec:

- `KEYS`: authoritative full-name → compact-name mapping.
- `mapKeys(plan)` / `mapKeys(compact, true)`: compact / expand JSON keys.
- `encode(plan)` / `decode(token)`: validated versioned compressed base64url serialization.
- `findTarget(target, root?)`, `fillForm(form, values, typingDelay?)`, `perform(step, typingDelay?)`: the same actions used by the guide.
- `mount()`: restore/start the floating guide from the URL or session storage.

The module has no top-level DOM access, so encode/decode work in modern Node as well as the browser. CLI: `node <skill>/assets/encode.mjs plan.json <base-url>`.

With Playwright or a similar browser tool, use the installed module inside page evaluation:

```js
const decoded = await page.evaluate(async token => {
  const { decode } = await import('/qa-guide-wizard.mjs')
  return decode(token)
}, token)

await page.evaluate(async () => {
  const { fillForm, findTarget } = await import('/qa-guide-wizard.mjs')
  await fillForm(findTarget({ id: 'reward-form' }), { name: 'QA coffee' }, 10)
})
```

For a mounted guide, prefer its public bridge so results and the two-phase state machine stay in sync:

```js
await page.evaluate(() => window.qaGuideWizard.pause())
await page.evaluate(() => window.qaGuideWizard.next()) // highlight
await page.evaluate(() => window.qaGuideWizard.next()) // act, then verify
// Or, instead of the second next(): drive the control yourself, then verify only.
await page.evaluate(() => window.qaGuideWizard.check())
const report = await page.evaluate(() => window.qaGuideWizard.report())
const snapshot = await page.evaluate(() => window.qaGuideWizard.snapshot())
```

`play()` resumes autoplay. `snapshot()` includes the expanded plan, current phase, index, configuration and recorded results. Raw state is also available at `sessionStorage['qa-guide-wizard:session']`. The bridge exists only after a plan mounts. Avoid racing autoplay and browser commands; pause first, then wait for any running action to finish. Calls to action helpers alone do not append guide results.

For controls requiring trusted browser input, operate them with the browser tool (locators, press, setInputFiles, dragTo) between `next()` and `check()`, so the result lands in the report. Browser evaluation is an integration API, not executable JavaScript embedded in a plan.
