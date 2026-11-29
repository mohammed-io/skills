# Plans

```json
{
  "version": 1,
  "id": "pr-16-create-reward",
  "title": "Create a reward",
  "prerequisites": "Signed in as owner@example.com; no reward named QA coffee",
  "start": "/business/rewards/new",
  "steps": [
    {
      "label": "Fill Name and Point cost",
      "action": "fillForm",
      "target": {"id": "reward-form"},
      "values": {"name": "QA coffee", "point_cost": "100"},
      "expect": {"target": {"name": "point_cost"}, "value": "100"}
    },
    {
      "label": "Click Save reward; the confirmation appears",
      "action": "click",
      "target": {"data-testid": "reward-save"},
      "expect": {"text": "Reward created"}
    }
  ]
}
```

The targets are illustrative; inspect the real markup.

## Targets

Pick controls by what the code names them, never by what the screen says: wording changes and translations break text targets. In order:

1. `id`, when the control already has a stable one (not generated at render).
2. `data-testid`. **When a control has no stable `id`, add a `data-testid` to the app code in the pull request**, then target it.
3. `name`, for form fields.

Add the attribute to the element that receives the click or input. If a shared component renders it, pass the attribute through to that element. Name it `<feature>-<control>` (`reward-save`); for a list row, include the record's stable key (`reward-row-qa-coffee`), not its position or database ID. Adding an attribute changes no behaviour, but the project's checks still apply.

If you may not change code, do not fall back to text: write the plan with the `data-testid` names it needs, mark the flow `unrun: needs data-testid <names>`, and list the files to change.

`encode.mjs` and `check.mjs` refuse a `target`, `destination` or `expect.target` without `id`, `data-testid` or `name`. The only exception is a control you cannot edit, such as a third-party widget: encode with `QA_ALLOW_TEXT_TARGETS=1`, and write `Text target: <control and why it cannot be edited>` under that flow's heading. `check.mjs` fails the flow without that line. Never use it for a control in the project's own code.

`expect.text` and `expect.contains` assert wording. Use them when the wording is the claim, such as an error message; otherwise expect a target by its id, with `visible`, `value`, `checked`, `disabled` or `count`.

## Adding test ids

Do this before encoding, for every control a flow acts on or expects.

1. **List** the controls, flow by flow.
2. **Find** each in the app code. Reuse a stable `id` or field `name`; otherwise add a `data-testid`.
3. **Pass it through.** A shared or library component may drop unknown props. Give it to the element that receives the event, and check the page: `document.querySelectorAll('[data-testid="reward-save"]').length` is `1`.
4. **Keep each one unique on screen.** Two controls with the same wording get different names, such as a dialog's opener and its confirm button: `reward-delete-open`, `reward-delete-confirm`. A list row carries its record's key.
5. **Commit** the attributes in the same pull request and run the project's checks. Then run the flows on that commit.

Done when every target resolves to exactly one element on the page it is used on.

## Rebuilding an older guide

A guide made before these rules may target wording that has since changed.

1. Run `check.mjs` on the description. It names each flow and step that targets wording.
2. Recover each plan from its link, so no step or expectation is lost:

   ```bash
   node --input-type=module -e "const { decode } = await import(process.argv[1]); console.log(JSON.stringify(await decode(process.argv[2]), null, 2))" <skill>/assets/runner.mjs <token>
   ```

3. Add the test ids as above, change only the targets, and keep every expectation as strict.
4. Encode, run every flow on the new commit, and publish over the old section.

## Writing steps

A person must be able to follow each step without the Act button.

- One flow per user journey, each with its own `id`, `title` and link.
- One action per step. The label names the control as it appears on screen, then the outcome. No step numbers; the runner adds them.
- `prerequisites` states role, data and flags. Sign-in belongs there, not in steps, unless sign-in is under test.
- `start` is the nearest stable route. For an edit, open the list, search for the fixture's unique seeded label, and click the matching row by its stable test ID. Scope assertions to the record or outcome reached through the UI.
- Put reusable setup in the PR’s `### Seed` section when a flow needs fixtures. State where to run the commands and how to reset a fixture after a flow changes it. List the expected fixture labels and starting values so the next agent can check the seed. Keep credentials out of the PR.
- Setup must work on a fresh checkout with the documented local host, test role and repository-relative seed command. Seed a stable, human-readable key for discovery and let the database assign its own ID. A second seed with different generated IDs must pass the same URL and steps.
- After a save, reopen the record and expect the stored value.

## Expectations

An expectation is **false before the action and true after it**.

- The runner fails a step whose expectation already held before the action. Expect something unique to this action, and reset data between runs.
- `visible: true` on the control just used is rejected at encode time.
- A rejected action expects its error message. `"unchanged": true` is for an outcome that must stay as it was; it is checked immediately, so follow it with a step that reloads and asserts.

`expect` takes at most one picker (`target`, `text` or `contains`) plus optional `visible`, `value`, `checked`, `disabled`, `url`, `count`. `count` cannot combine with `visible`, `value`, `checked` or `disabled`. Every acting step and `assert` needs one; `show` needs a target or an expect. Checks retry for `step.timeout` ms (default 5000).

## Actions

| Action | Parameters |
| --- | --- |
| click | target |
| type | target, value (clears then types) |
| fillForm | target (form or container), values (field names to values; radios by value) |
| select | target (native select), value |
| check | target, value (boolean) |
| upload | target, file (fixture) |
| key | target, value (key or array; chords such as Control+Enter) |
| drag | target, destination (HTML drag-and-drop events) |
| navigate | value (same-origin path) |
| assert | expect |
| show | target or expect; highlights for a human to look |
| wait | value (ms) |

A target holds one of `id`, `name`, `data-testid`, `text`, `contains`, `aria-label`, `role`; `role` may pair with one other. Missing or ambiguous targets fail. Custom dropdowns need explicit click steps.

Fixtures: `{"name":"qa.png","type":"image/png","color":"#ffbf38","width":64,"height":64}` is a real image; `{"name":"empty.txt","type":"text/plain","size":0}` is dummy bytes (up to 20 MB), not a valid PDF or document.

## Running

**Next** highlights a step. Then **Act** performs it, or the tester does it by hand and presses **Check**. Autoplay uses Act and stops at a failure. The panel's Steps list shows every step's Do and Expect. **Restart** returns to `start`.

The app must load the runner on every page a flow visits. Trusted keyboard shortcuts, OS dialogs, file pickers and pointer-driven sortables may not simulate: perform them by hand and press Check. DOM checks prove nothing about backend isolation, stored rows or sent messages.

## Links

Never hand-encode; `encode.mjs` does it. Links are limited to 8000 characters (`QA_URL_BUDGET`), and proxies may allow less: split the plan. No credentials or secrets in URLs.
