---
name: qa-guide-wizard
description: Generate guided browser QA flows and backend verification instructions from PR changes, with compact clickable QA links and step failure reports.
---

## Setup

Run on first use or when asked to set up/update an integration. Read existing `docs/agents/qa-guide-wizard.md` first and preserve custom instructions.

1. Inspect the stack, global layouts/entrypoints, public directory, environment/preview configuration, package/task scripts, test configs and project agent docs. Discover actual commands; distinguish an installed Playwright suite from browser tools available to the agent.
2. Create/update `docs/agents/qa-guide-wizard.md` with stack, local/preview URL resolution, app startup/setup, browser tooling, test frameworks and locations, exact full/focused test commands (including example selection), lint/typecheck tasks, runner integration, publishing destinations (PR description, issue tracker, or both), how to resolve their target PR/issue, and additional project instructions. Mark unavailable/unknown tooling explicitly.
3. Copy `assets/runner.mjs` to `public/qa-guide-wizard.mjs` (or the stack's public equivalent). Add one global module script importing `mount()` and calling it after DOM readiness. Gate the script tag to development and the project's actual preview environment, excluding production. Adapt to the framework's layout/CSP conventions; make repeated setup idempotent.
4. Verify the copied runner matches the asset, the loader covers destination pages, and environment gates exclude production. Run relevant existing checks and a browser smoke check when available; report any unverified checks.

## Generate QA

Read `docs/agents/qa-guide-wizard.md`. If absent, run Setup first. Inspect the PR diff against its actual parent (account for stacked PRs), affected screens, tests, and prerequisites.

For browser changes, read [the plan format](references/plans.md), including its Writing clear flows section. The output for a PR is a list of flows — one per user journey. Generate detailed labeled steps: precise targets, one action per step, and an `expect` on every acting step. Use generated fixtures and `fillForm` for forms; include negative paths. Plans contain data, never executable code.

Agents using Playwright should read [the browser API](references/browser-api.md); the bundled runner exports the exact mapping, serializer, decoder and action helpers.

For each flow, publish:

- `### Flow N — <title>` — the plan's title, naming the flow.
- A prerequisites line (e.g. `Prerequisites: Signed in as owner@example.com`).
- The flow's link on its own line.
- Readable numbered steps, each with its expectation derived from the plan's `expect`.

Produce all flows' links in one command: `node <skill>/assets/encode.mjs flow1.json flow2.json [base-url]`. With several plans it prints one `<title>\t<url>` line per plan; with a single plan it prints the bare URL. Split again if the encoder rejects the URL budget. Publish to the destinations configured in `docs/agents/qa-guide-wizard.md` as part of generating QA, unless the user requests draft-only output. Never auto-chain links.

For backend-only changes, provide ready-to-paste console commands with expected output or exact test/spec examples and commands; distinguish instructions from checks actually run.

### Check

After changing the runner, run `node --test --test-force-exit assets/runner.test.mjs` from the skill directory.

### Record a flow

With the app already running on the PR's code, record a link autoplaying in a real browser:

`node <skill>/assets/record.mjs <link> <out.webm> [--login --email E --password P] [--submit-after N] [--registration] [--hold MS]`

Run from the project root so Playwright resolves there; `CHROME_PATH` picks the browser.

- `--email` / `--password` prefill the sign-in fields the plan stages.
- `--login` signs in at `/sign_in` first (needs both flags), so the plan starts signed in and carries no sign-in steps.
- `--submit-after N` pauses when step N has passed and clicks the form's submit button — the human action a plan leaves to the tester.
- `--registration` completes the registration wizard's account and kind steps when step 1 has passed (`--submit-after N` picks another step).
- `--hold MS` keeps recording MS after the run ends (default 2500).

## Publish

Follow the project context's destinations, target resolution and issue-tracker conventions. Include links, prerequisites, ordering, steps/expectations and backend commands/spec references where relevant. Update one identifiable QA section in the PR description and/or one QA comment/section on the linked issue; preserve unrelated content and preview markers, and update existing QA output instead of duplicating it. Use the connected tracker tool or project-approved CLI. Read back each destination to verify the links were saved, and return links to the updated PR/issue. Report unresolved targets or failed writes explicitly; do not create an unrelated issue or claim publication succeeded. If destinations are unspecified, return the prepared QA content and configure publishing during Setup.

Read failure reports from browser `sessionStorage['qa-guide-wizard:session']` when browser access is available, or accept the copied report. Diagnose by plan id, step, action, expectation, actual error and URL.

Run Setup again if the integration is missing or outdated. Keep the loader available without a plan so saved sessions resume; the panel appears only with a URL plan or saved session.
