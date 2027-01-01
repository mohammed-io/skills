---
name: setup-ui-gate
description: Write a project's UI gate config and context so the ui-gate skill can run there.
disable-model-invocation: true
---

# Setup UI Gate

Run once per project, and again to update. Tell the user which files you will change before editing.

1. **Inspect** the front ends (apps, their dev commands and sign-in), design docs, Storybook, CI and any existing UI rules in agent docs.
2. **Ask** in one batch, with a recommendation each, whatever the code doesn't answer:
   - the surfaces, their widths and which width is pictured;
   - the design doc for each surface, and its rules a script can decide;
   - any surface with one colour scheme, or with tap targets under 44px, and why;
   - accepted exceptions, each with its reason and who approved it.
3. **Write** `ui-gate.config.mjs` at the root, following [../ui-gate/references/config.md](../ui-gate/references/config.md). Every exception and loosened value carries the user's reason, never yours. On update, keep the user's rules.
4. **Write** `docs/agents/ui-gate.md` from the template.
5. **Install** what the config points at (`playwright`, `@babel/parser`, the `impeccable` skill) with the project's package manager, after asking.
6. **Keep it lean.** Write only rules that are common, cheap and reliable, and hold on any screen: no page URLs, ids or text. Create a small test file for them, outside the skill folder, that loads the real config.
7. **Verify.** Run `gate.mjs source --base HEAD`, then `render` for one real screen of each surface in the running app. Done when the gate runs on all of them. Report the findings without fixing them, and any surface you could not run.

## Config skeleton

```js
export default {
  tools: { playwright: "package.json", parser: "package.json" },
  ui: { include: [/^src\/.*\.(tsx|css)$/], exclude: [/\.(test|stories)\.tsx$/] },
  stories: null,
  surfaces: { web: { widths: [320, 390, 1280], photograph: 390, design: null } },
  errorHeadings: [],
  sourceRules: [],
  renderRules: [],
  exceptions: [],
};
```

## Template

````markdown
# UI gate in this project

## Run the apps
<per surface: command, URL, what it needs, what it must never reach>

## Sign in
<per surface: how to get a cookie or saved state for a test account>

## Data
<how to make a throwaway database or seed; which requests to `--hold`, `--fail` or `--stub` for loading, failed and refused states; data rendered on the server, which has to be seeded>

## Design rules
<design doc per surface, and the rules a person has to judge>

## Rules
Tested by <test file, with its command>. When a UI problem slips past the gate, consider a rule: only if it is common, cheap and reliable, and holds on any screen. Merge or remove rules that no longer earn their place.
````
