---
name: setup-qa-guide-wizard
description: Install the QA guide wizard runner in a project and define how QA appears on its pull requests.
disable-model-invocation: true
---

# Setup QA Guide Wizard

Run once per project, and again to update. Tell the user which files you will change before editing.

1. **Inspect** the root layouts and HTML entry points, static directory, environment and preview config, existing PR QA sections, and `docs/agents/qa-guide-wizard.md`.
2. **Copy the runner** [runner.mjs](../qa-guide-wizard/assets/runner.mjs) to `<static dir>/qa-guide-wizard.mjs`, byte for byte.
3. **Add the script** once to every root layout or HTML entry that renders app pages, just before `</body>`:

   ```html
   <script type="module" src="/qa-guide-wizard.mjs?auto"></script>
   ```

   | Stack | Static dir | Script goes in |
   |---|---|---|
   | Rails | `public/` | page layouts in `app/views/layouts/`, skipping mailers |
   | Next.js | `public/` | `app/layout.tsx` or `pages/_document.tsx` |
   | Vite SPA | `public/` | `index.html`, injected by a `transformIndexHtml` plugin |
   | Laravel | `public/` | root Blade layouts |
   | Other | the one served at `/` | each shared layout or HTML entry |

   Wrap it in the project's environment check so it renders in development and the actual preview environment, and is absent in production. Follow the framework's CSP (nonce) and base path. Keep it loaded without a plan so saved sessions resume.
4. **Ask** in one batch, with a recommendation each, whatever the existing doc doesn't answer:
   - the host URL or URLs that QA links open on;
   - where before and after pictures are hosted: a separate assets branch, attached by hand, or an image host;
   - where QA is published.
5. **Write** `docs/agents/qa-guide-wizard.md` from the template. It defines how QA appears on a pull request, and nothing else: the stack, app startup and runner install stay out. On update, keep the user's own QA rules and cut the rest.
6. **Verify.** Done when the copy matches the asset, every page layout has exactly one tag, production output omits it, and relevant project checks plus a browser smoke check pass. Report any check you could not run.

## Template

````markdown
# QA on a pull request

## Hosts
<environment: URL, one line per host that links are generated for>

## Where
<PR description section, issue comment>

## Format
```markdown
## QA

### Flow 1 — <title>
Prerequisites: <role, data, flags>

[Open the QA flow](<url printed by encode.mjs, one line per flow>)

1. <step>
   Expect: <result>

| Before | After |
| --- | --- |
| ![Before](<url>) | ![After](<url>) |

### Tests
- `<command for the tests covering the change>`: <passed | failed | not run, why>

### Results
| Claim | Checked by | Result |
| --- | --- | --- |
```

## Pictures
<how they are hosted: exact upload commands and link form>
- Each flow that changes a screen has Before (base branch) and After (PR head): same page, data and window size, wizard minimized, test data only. A new screen has `new screen` as Before. No screen change, no table.
````
