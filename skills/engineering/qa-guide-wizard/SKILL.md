---
name: qa-guide-wizard
description: Generate guided browser QA flows and backend verification instructions from PR changes, with compact clickable QA links and step failure reports. Use when asked for QA flows for a PR, or to "set up QA guide wizard".
---

# QA guide wizard

## 0. Required before anything else

**Find and read `docs/agents/qa-guide-wizard.md` from the repository root, in full, before any other step.** It holds the project's hosts, format and picture rules, and it wins over this skill. If your branch does not have it, read it with `git show origin/<base branch>:docs/agents/qa-guide-wizard.md`. Without that file, do not guess the format and do not continue to the steps below.

If that file or the runner is missing or outdated, or you are asked to set up or update, say that setup edits app files, then follow [/setup-qa-guide-wizard](../setup-qa-guide-wizard/SKILL.md).

## 1. Claims

From the issue, PR description and diff against its actual parent (account for stacked PRs), number every changed behaviour. Done when each changed file maps to a claim or changes no behaviour.

## 2. Flows

Load the `qa-challenge` skill. Each claim gets:

- **Works:** a flow on the success path.
- **Breaks:** the attacks and recovery checks `qa-challenge` selects, as steps.

Write them as [plans](references/plans.md). **Target controls by `id` or `data-testid`, never by their text.** When a control has neither, add a `data-testid` to the app code in the pull request, following [Adding test ids](references/plans.md#adding-test-ids). To update a guide that targets text, follow [Rebuilding an older guide](references/plans.md#rebuilding-an-older-guide). What a browser cannot check (rows, jobs, messages, races, outages) gets an exact command or test with its expected output. Show the command for the tests covering each claim, or mark it `untested`.

Done when every claim has a step or a command, and every target is an `id`, `data-testid` or `name` that resolves to one element on its page.

## 3. Prove

Run every flow and command on the PR's code before publishing. Never use production; ask before sending messages, moving money or deleting shared data. Take the project doc's pictures here, running the base branch in a separate worktree so uncommitted work is untouched.

- Wrong step: fix the plan.
- Product bug: report it, and keep its expectation as strict.
- Could not run: mark it `unrun: <reason>`.

To drive flows with a browser tool, use [the browser API](references/browser-api.md).

## 4. Publish

Encode all flows at once, once per host in the project doc: `node <skill>/assets/encode.mjs flow1.json flow2.json <host>`. Links never chain.

### Link format

`encode.mjs` prints each link ready to paste. Write that line into the PR description unchanged, alone on its line, under the flow's `### Flow <number> — <title>` heading, exactly one per flow:

```markdown
[Open the QA flow](<host><start path>?_qa_plan=<token>)
```

Targets are enforced: the checker fails any flow whose link targets a control by its wording. The URL must carry the `_qa_plan` query parameter with the encoded token (`&_qa_plan=` when the start path already has a query). A URL without it is not a QA link. Never type, shorten or edit a link. A placeholder, a bare URL or other link text is not a link. An unrun flow still has its link, plus `unrun: <reason>`. A change with nothing to open in a browser says `No browser flow: <reason>` instead of flows.

Follow the project doc's format, pictures and destinations exactly, with steps and expectations taken from the plans. Unless asked for a draft, update the one existing QA section, preserve the rest, and read it back, checking that pictures render. Report a failed upload or write.

### Check

Run the checker on the description before publishing, and again on what you read back:

```bash
node <skill>/assets/check.mjs body.md   # or: gh pr view <number> --json body --jq .body | node <skill>/assets/check.mjs -
```

Done only when it prints `QA guide: passed`. Fix the guide, never the checker. If it fails, the guide is not published and the work is not finished.

For failure reports and video, see [reports and recordings](references/recording.md).

## Changing the runner

From the skill directory: `npm install && npm test`.
