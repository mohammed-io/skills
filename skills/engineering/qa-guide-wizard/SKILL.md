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

## 3. Run the draft

If any flow needs data, include a `### Seed` section under `## QA`, before the flow headings. Make it a self-contained handoff an agent can run from the PR description. Include the disposable database and schema setup, executable repository-relative seed commands (or inline SQL), required flags, test roles and stable fixture labels with their expected starting state. Each flow names the fixture it needs in its prerequisites. Verify the seed from the published instructions during the clean replay. Use synthetic records identifiable by a stable business key or a unique label. Start at a collection page and reach records through the UI. Keep database-generated IDs, personal accounts, saved session values, absolute local paths and machine-specific hosts out of plans and setup instructions.

Run every flow and backend command on the PR's code. Use the real app and a disposable database. Ask before sending messages, moving money or deleting shared data. Take the project doc's pictures here, using a separate worktree for the base.

Fix a wrong step and rerun. Record product defects with the original expectation and the failing step. Mark a flow you cannot run `unrun: <reason>`.

## 4. Verify the finished guide

Encode all flows at once, once per host in the project doc: `node <skill>/assets/encode.mjs flow1.json flow2.json <host>`. Links never chain.

Once the guide, links and seed instructions are written, run a clean replay:

1. Start the exact PR head against a second disposable database. Run only the written setup and seed instructions. Give the seeded records different generated IDs from the draft run. Use a fresh browser context with a seeded test sign-in.
2. Open each exact link from the finished description. Follow its prerequisites and drive the visible wizard controls. When a step needs trusted input, do the action described by the step and use **Check**. Assert each journey's final outcome, including any backend state required by the claim.
3. Save the runner report with the tested PR head, flow link and seed command. Require passed steps to equal total steps, with zero failed, skipped or pending. For a manual or display step, also capture the specific outcome it asks the tester to verify.
4. Fix and restart the affected replay from a fresh state if a step fails, a fixture cannot be found, or setup needs an undocumented value. A blocked replay keeps its reason and cannot be reported as passed or QA complete.

Use [the browser API](references/browser-api.md) to read the report. After publication, read back the guide and compare its links to the replayed links. A changed link or app commit requires another replay.

## 5. Publish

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
node <skill>/assets/check.mjs body.md --replays replays.json --head <PR head SHA>
```

`replays.json` is an array of `{ "url": "<exact guide link>", "head": "<tested commit>", "seed": "<setup and seed command>", "report": <runner report> }` objects. Use the report from the clean replay, including its original step results. Run the same command against the published description.

Done only when it prints `QA guide: passed`. Fix the guide, never the checker. If it fails, the guide is not published and the work is not finished.

For failure reports and video, see [reports and recordings](references/recording.md).

## Changing the runner

From the skill directory: `npm install && npm test`.
