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

Add the attribute to the element that receives the click or input. If a shared component renders it, pass the attribute through to that element. Name it `<feature>-<control>` (`reward-save`); for a list row, include the record's stable key (`reward-row-qa-coffee`), not its position. Adding an attribute changes no behaviour, but the project's checks still apply.

If you may not change code, do not fall back to text: list the controls that need a `data-testid` and mark their flows `unrun: <reason>`.

`encode.mjs` refuses a `target`, `destination` or `expect.target` without `id`, `data-testid` or `name`. Only for a control you cannot edit, such as a third-party widget, run it with `QA_ALLOW_TEXT_TARGETS=1` and say which control in the pull request.

`expect.text` and `expect.contains` assert wording. Use them when the wording is the claim, such as an error message; otherwise expect a target by its id, with `visible`, `value`, `checked`, `disabled` or `count`.

## Writing steps

A person must be able to follow each step without the Act button.

- One flow per user journey, each with its own `id`, `title` and link.
- One action per step. The label names the control as it appears on screen, then the outcome. No step numbers; the runner adds them.
- `prerequisites` states role, data and flags. Sign-in belongs there, not in steps, unless sign-in is under test.
- `start` is the page nearest the change. For an edit, open the list and click a row; the tester never pastes an id.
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
