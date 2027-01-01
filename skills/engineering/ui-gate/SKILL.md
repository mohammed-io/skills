---
name: ui-gate
description: Mandatory blocking gate for every UI change and UI screenshot. Use before committing, reviewing or opening/updating a pull request that changes any screen, component or style, and before taking or publishing any screenshot or QA picture.
---

# UI gate

No UI is done, and no screenshot is published, until the gate passes. The gate has two halves, and **a script PASS is only the first**:

1. **The script** checks common faults in the rendered page, on every surface, in light and dark: content off screen, broken images, error screens, page errors, exactly one `<main>`, tap targets, focus rings clipped (proved by comparing pixels), impeccable's detector, and the project's own rules.
2. **You open every screen's pictures and judge them.** No static rule sees hierarchy or meaning.

**Violating the letter of these rules is violating their spirit.**

## Real app first (required)

**Evidence comes from the running app.** That includes the hard states: loading, empty, failed, long content and no permission. Try to reach each one there before anything else:

| State | How, in the running app |
| --- | --- |
| Loading | `--hold "<url glob>"`: the request is never answered |
| Failed or offline | `--fail "<url glob>"` (network drop) or `--stub "<url glob>=500"` |
| No permission | a seeded account without it, or `--stub "<url glob>=403"` |
| Empty | seeded throwaway data with none, or `--stub "<url glob>=200,empty.json"` |
| Long content | seeded long names and many rows, or `--stub "<url glob>=200,long.json"` |

A failing run winds the page's clock past retry delays before the check; still look that the picture shows the failure and not a spinner. Prefer seeded data; stub what seeding cannot produce. The flags are given per run, never written in the config, and repeat as needed. A flag that matches no request fails the run. They act on requests the browser makes: data rendered on the server has to be seeded, or reached by clicking through (`--steps`) so the browser asks for it.

A Storybook story or similar is the **last resort**, only where the config allows stories, and the report says why the running app could not show the state. Otherwise the state is `not verified`, with why.

| Excuse | Reality |
| --- | --- |
| "There is already a story for it" | A story is not the app. Try the app first. |
| "I cannot make the server fail" | `--fail` or `--stub`. |
| "The data is hard to set up" | Seed it or stub it, or report `not verified`. |

## Look at every picture (required)

A pass writes each screen at its narrowest, main and widest width, in every scheme: `<name>.png`, `<name>-dark.png`, `<name>-320.png`, `<name>-320-dark.png` and so on. **Open all of them**, for every screen and state, and judge:

- hierarchy, alignment, spacing and grouping: what does each line of text seem to belong to;
- copy: plain, short, the user's words;
- legibility and contrast, above all in dark mode (logos, icons, placeholders, disabled text);
- anything hidden, cut off, wrapped badly, overlapping, or pushed out of sight;
- the waiting, empty and failed states.

Ask of every screen: **"make this more legible and scannable, according to Nielsen Norman guidelines"**. Check:

- **F-pattern and layer-cake scanning:** the first words of headings, labels and rows carry the meaning.
- **Clear hierarchy:** one obvious primary heading and action; groups the eye finds without reading.
- **Short, plain text:** cut needless words, break long text into lists.
- **Consistent alignment:** values line up in columns; numbers right-aligned; labels and values easy to pair.
- **Legible type:** body text large enough, comfortable line length, WCAG AA contrast in light and dark.
- **Visible status:** state, counts and next step seen at a glance.

Apply the `impeccable` skill to what you see. Fix what you find, run the script again, and look again.

| Excuse | Reality |
| --- | --- |
| "ui-gate: PASS, so it's done" | The script passes screens that are plainly wrong. Not done until you have looked. |
| "I looked at the light one" | Dark and narrow break separately. Open all of them. |
| "Nothing changed on that width" | You only know by looking. |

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

A failure writes no picture.

| Need | Flag |
| --- | --- |
| Signed in with one cookie | `--cookie name=value` |
| Signed in with a saved Playwright state | `--storage-state state.json` |
| Reach a state by clicking and typing | `--steps steps.json` |
| Picture the bottom, or the whole page | `--scroll bottom`, `--full-page` |
| Reach a loading, failed or stubbed state | `--hold`, `--fail`, `--stub` (above) |

`steps.json` is a list such as `[{"role":"button","name":"Next"},{"label":"Name","value":"Sam"}]`. Steps replay at every width and scheme, so they never submit: do the submitting flow yourself, then gate the screen it leaves.

Run `render` for **every screen and state the diff changes**, including its loading, empty and failed states. Mark whatever a person has to see without scrolling (a total, the primary action, a message composer) with `data-ui-gate="on-open"` in the component, and the script holds it on every screen that shows it; unmarked elements are not checked.

## Loading and waiting states

The script cannot see waits, so check them yourself, by reading the diff and by looking.

**Scan the code.** For every action in the diff that waits on the network or a slow task (upload, submit, query, file read, camera start), find what the person sees while it runs:

- Something changes at once, where they acted: a pending button with its label kept, a tile with a spinner, or a skeleton shaped like the content. A frozen screen, a blank area or a whole-page spinner for a local action is a finding.
- It is announced: `aria-busy`, or visually hidden text such as "Saving".
- A repeat is blocked where it would duplicate, and nothing else is blocked.
- A failure stays visible where it happened, with a way to retry or remove. One that vanishes or only logs is a finding.
- Counts, totals and enabled buttons ignore work still running.
- The first load of a list or record has a loading and an empty state, and neither shifts the layout when data lands.
- **Tabs and view switches change at once.** A tab, segmented control or similar switch never waits for data: the new panel shows first, and its data loads inside it with its own loading state. Read the diff for a fetch, route loader or `await` that sits between the tap and the switch.

**Look at it.** Render each wait with `--hold` and its failure with `--fail` or `--stub` (with `--steps` when a click starts it), and judge: can a person tell at a glance that their action was received? For what the flags cannot hold, slow or cut the network in the running app (DevTools or CDP `Network.emulateNetworkConditions`). With the network slowed, also click each tab or view switch on the screen: the selection and the panel must change immediately.

## Rules for what slipped through

When a UI problem got past the script (found by you, a reviewer, QA or a user), consider adding a rule to `ui-gate.config.mjs` with the fix. It is a judgement call. A rule earns its place only if the problem is **common, cheap to check and reliable**; most one-off problems are simply fixed.

- A rule finds a kind of problem on any screen. The gate is not an end-to-end test: no URL, route, test id, element id or page text, and never one page's content or flow. The config refuses what it can detect.
- Give it a small test: one page or snippet it rejects, one it accepts.
- Keep the config lean and the run fast: merge rules that overlap, remove ones that no longer earn their place or raise false alarms.
- A rule with nothing project-specific in it is worth proposing for the shared skill.

## Absolute rules

1. **Evidence is the real screen.** Run the changed flows in the local app against throwaway data, never production (see "Real app first"). Never write a harness, throwaway story, wrapper `<main>`, extra width or padding, or a made-up heading to get a picture.
2. **A state you cannot reach is never faked.** Seed it or stub its request; a committed story is the last resort. A broken story or mock is a bug to fix.
3. **After pictures come only from `--out`.** No manual, browser-tool or cropped substitutes. Two exceptions: a Before picture is a plain capture of the base branch in the same state, and a wait held on screen is captured by hand.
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

Per screen or state:

- URL, `PASS`, and how the state was reached (seed, steps, `--hold`, `--fail`, `--stub`, or a story and why);
- **Looked at:** the pictures you opened, and what you judged in them;
- findings, or "none found" after looking.

A screen without a "Looked at" line has not passed. Anything not gated or not looked at is listed as `not verified`, with why.

**Every finding is listed and carries its state as the first character of its line**, wherever findings are written: your reply, a pull request description and a comment.

- `✅` fixed: the code is changed **and** the script passed that screen again and you looked again. Say what fixed it.
- `❌` not fixed: say why.

```markdown
Orders list: /orders, PASS
Looked at: 320 and 390, light and dark: hierarchy, row alignment, copy, dark contrast, empty state
- ✅ Order page scrolls sideways at 390px: the item grid now has one column on phones.
- ❌ Search placeholder is hard to read in dark: waiting for the owner's decision.
```

Never delete a fixed finding: keep its line and change `❌` to `✅`. Never mark `✅` from reading the code alone. A report with an unmarked finding is incomplete.
