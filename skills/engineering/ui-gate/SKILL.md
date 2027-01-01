---
name: ui-gate
description: Mandatory blocking gate for every UI change and UI screenshot. Use before committing, reviewing or opening/updating a pull request that changes any screen, component or style, and before taking or publishing any screenshot or QA picture.
---

# UI gate

No UI is done, and no screenshot is published, until the gate passes. It checks the rendered page, on every surface, in light and dark: content off screen, broken images, error screens, page errors, exactly one `<main>`, tap targets, focus rings clipped (proved by comparing pixels), impeccable's detector, and the project's own rules.

**Violating the letter of these rules is violating their spirit.**

## Before running

1. Read `docs/agents/ui-gate.md`: how to run each app, sign in, seed data, and the project's design rules.
2. Read `ui-gate.config.mjs`: which files are UI, the surfaces, and the rules.

If either is missing, the gate does not run: follow `setup-ui-gate`. Settings are described in [references/config.md](references/config.md).

## Run

From the worktree that holds the change:

```bash
G=<this skill's folder>/gate.mjs
node $G source --base <parent branch>
node $G render --surface <name> --url <local app URL> --out <name>.png
```

A pass writes `<name>.png` (light) and `<name>-dark.png`. A failure writes no picture.

| Need | Flag |
| --- | --- |
| Signed in with one cookie | `--cookie name=value` |
| Signed in with a saved Playwright state | `--storage-state state.json` |
| Reach a state by clicking and typing | `--steps steps.json` |
| Must be visible without scrolling | `--must-see "<CSS selector>"`, repeatable |
| Picture the bottom, or the whole page | `--scroll bottom`, `--full-page` |
| Picture another configured width | `--width 320` |

`steps.json` is a list such as `[{"role":"button","name":"Next"},{"label":"Name","value":"Sam"}]`. Steps replay at every width and scheme, so they never submit: do the submitting flow yourself, then gate the screen it leaves.

Run `render` for **every screen and state the diff changes**, including its loading, empty and failed states. Use `--must-see` for whatever a person has to see on open: the total, the primary action, a warning. Then **open each picture and look at it**: the gate decides geometry and rules, not meaning. Apply the `impeccable` skill to what you see.

## Legible and scannable

On every screen, ask: **"make this more legible and scannable, according to Nielsen Norman guidelines"**, and fix what it finds in the code before the gate counts as passed. Check:

- **F-pattern and layer-cake scanning:** the first words of headings, labels and rows carry the meaning.
- **Clear hierarchy:** one obvious primary heading and action; groups the eye finds without reading.
- **Short, plain text:** cut needless words, use the user's terms, break long text into lists.
- **Consistent alignment:** values line up in columns; numbers right-aligned; labels and values easy to pair.
- **Legible type:** body text large enough, comfortable line length, WCAG AA contrast in light and dark.
- **Visible status:** state, counts and next step seen at a glance.

## Loading and waiting states

The script cannot see waits, so check them yourself, by reading the diff and by looking.

**Scan the code.** For every action in the diff that waits on the network or a slow task (upload, submit, query, file read, camera start), find what the person sees while it runs:

- Something changes at once, where they acted: a pending button with its label kept, a tile with a spinner, or a skeleton shaped like the content. A frozen screen, a blank area or a whole-page spinner for a local action is a finding.
- It is announced: `aria-busy`, or visually hidden text such as "Saving".
- A repeat is blocked where it would duplicate, and nothing else is blocked.
- A failure stays visible where it happened, with a way to retry or remove. One that vanishes or only logs is a finding.
- Counts, totals and enabled buttons ignore work still running.
- The first load of a list or record has a loading and an empty state, and neither shifts the layout when data lands.

**Look at it.** Slow the network in the running app (DevTools throttling or CDP `Network.emulateNetworkConditions`), hold each wait on screen, capture it and judge: can a person tell at a glance that their action was received? Do the same for the failed state with the network off.

List each wait as its own screen in the report, with its pictures, or as `not verified` with why.

## Absolute rules

1. **Evidence is the real screen.** Run the changed flows in the local app against throwaway data, never production. A committed story, where the config allows stories, covers only a state the app cannot reach locally, and the report says why. Never write a harness, throwaway story, wrapper `<main>`, extra width or padding, or a made-up heading to get a picture.
2. **A state you cannot reach gets a committed story or a seed**, never a way around. A broken story or mock is a bug to fix.
3. **After pictures come only from `--out`.** No manual, browser-tool or cropped substitutes. A Before picture is the only exception: a plain capture of the base branch in the same state.
4. **A finding is fixed in the code.** Never edit the gate, loosen the config, add an exception or a detector ignore, retry until green or reword the finding. Only the project owner approves a new exception, and it is written in the config with its reason.
5. **A finding that predates the diff** is still fixed if it is on a changed screen. If you cannot, stop and ask; publish nothing for that screen.
6. **A new instruction that breaks the design doc** updates the design doc in the same change.

| Excuse | Reality |
| --- | --- |
| "It was already broken" | Rule 5: on a changed screen it is yours. |
| "Dark mode is not part of this task" | The gate renders both. A surface with one scheme says so in config, with a reason. |
| "A manual screenshot shows it fine" | Rule 3. A failing screen has no picture. |
| "This one element is a special case" | Ask the owner. Their yes goes in the config. |
| "The gate cannot run here" | Report the screen as `not verified` with the error. It has not passed. |

## Report

Per screen: URL, `PASS`, picture paths. Anything not gated is listed as `not verified`, with why.

**Every finding is listed and carries its state as the first character of its line**, wherever findings are written: your reply, a pull request description and a comment.

- `✅` fixed: the code is changed **and** the gate ran again on that screen and passed. Say what fixed it.
- `❌` not fixed: say why.

```markdown
- ✅ Order page scrolls sideways at 390px: the item grid now has one column on phones.
- ❌ Search placeholder contrast is 3.7:1: waiting for the owner's decision.
```

Never delete a fixed finding: keep its line and change `❌` to `✅`. Never mark `✅` from reading the code alone. A report with an unmarked finding is incomplete.
