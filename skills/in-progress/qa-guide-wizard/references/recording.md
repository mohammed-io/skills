# Reports and recordings

## Failure reports

Read `sessionStorage['qa-guide-wizard:session']` in the tester's tab, or take the copied report. Diagnose from the first failure (`rootCause`): step, action, expectation, actual error, URL and console or network events. Later failures may only follow from it.

Session storage is per origin and tab, survives reload and clears when the tab closes. It holds one flow, so copy the report before loading another.

## Record a flow

With the app running on the PR's code, from the project root so Playwright resolves:

`node <skill>/assets/record.mjs <link> <out.webm> [--login --email E --password P] [--submit-after N] [--hold MS]`

- `--email` / `--password` prefill the sign-in fields the plan stages.
- `--login` signs in at `/sign_in` first (needs both), so the plan carries no sign-in steps.
- `--submit-after N` pauses after step N passes and clicks the form's submit button.
- `--hold MS` keeps recording after the run ends (default 2500).

`CHROME_PATH` picks the browser. Exit code: 0 passed, 1 a step failed, 2 usage or mount error, 3 Playwright missing.
