---
name: setup-qa-guide-wizard
description: Install the QA guide wizard runner in a project and write its config doc.
disable-model-invocation: true
---

# Setup QA Guide Wizard

Run once per project, and again to update. Read `docs/agents/qa-guide-wizard.md` first and keep custom instructions. Tell the user which files you will change before editing.

1. **Inspect** the stack, root layouts and HTML entry points, static directory, environment and preview config, package and task scripts, test configs, and agent docs. Discover actual commands; an installed Playwright suite differs from browser tools available to you.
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
4. **Write** `docs/agents/qa-guide-wizard.md`: stack, local and preview URL resolution, app startup, browser tooling, test frameworks and locations, full and focused test commands (including selecting one example), lint and typecheck tasks, runner integration, publishing destinations (PR description, issue tracker, or both) and how to resolve the target PR or issue, and extra project instructions. Mark unknown or unavailable tooling.
5. **Verify.** Done when the copy matches the asset, every page layout has exactly one tag, production output omits it, and relevant project checks plus a browser smoke check pass. Report any check you could not run.
