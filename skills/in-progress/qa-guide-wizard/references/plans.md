# Plans

```json
{
  "version": 1,
  "id": "pr-16-create-reward",
  "title": "Create a reward",
  "start": "/business/rewards/new",
  "config": {"delay": 1000, "typingDelay": 10},
  "steps": [
    {
      "label": "Reward fields are filled in",
      "action": "fillForm",
      "target": {"id": "reward-form"},
      "values": {"name": "QA coffee", "point_cost": "100"},
      "expect": {"target": {"name": "point_cost"}, "value": "100"}
    },
    {
      "label": "Save; the confirmation appears",
      "action": "click",
      "target": {"text": "Save reward"},
      "expect": {"text": "Reward created", "visible": true}
    }
  ]
}
```

Inspect actual markup; the example's targets are illustrative. A target holds one of `id`, `name`, `data-testid`, `text`, `contains`, `aria-label`, `role`; `role` may pair with one other kind. Text/contains match trimmed text, preferring the deepest matching element. Missing or ambiguous targets fail. Labels state the outcome and must not start with a step number (the runner adds numbering). Form values map actual field names to values; radio values choose a matching option. Custom dropdowns need explicit click steps.

`start` names the page the flow begins on. The runner navigates there once on a fresh link import, and Restart returns there at step 1. Start as close to the feature change as the data allows — every step before the change is noise that can fail. A new-record form starts directly on its new page (`"start": "/business/rewards/new"`). An edit flow cannot know a record id ahead of time: start from the index and click into an existing row, or create one first when the list may be empty; never ask the human to paste an id into a plan. Plans assume their prerequisites hold — state them alongside the link (seeded rows, signed-in session, fixture present).

Actions:

| Action | Parameters |
| --- | --- |
| click | target |
| type | target, value (clears then types) |
| fillForm | target (form/container), values (field names to values) |
| select | target (native select), value |
| check | target, value (boolean) |
| upload | target, file (fixture object) |
| key | target, value (key or array; chords such as Control+Enter) |
| drag | target, destination (another target; HTML drag-and-drop events) |
| navigate | value (same-origin path) |
| assert | expect |
| show | target or expect — highlight and narrate only; the panel chip reads Show |
| wait | value (milliseconds) |

`expect` takes exactly one picker — `target`, `text`, or `contains` — plus optional `visible`, `value`, `checked`, `disabled`, `url`, `count` (`count` cannot combine with `visible`/`value`/`checked`/`disabled`). Every acting step — click, type, fillForm, select, check, upload, key, drag, navigate, assert — must have `expect`; `show` needs a target or an expect. Checks retry up to step.timeout (default 5000 ms). An unasserted action passing only means execution returned without an error; visual quality is not machine verified.

Fixtures: `{name:"qa.png",type:"image/png",color:"#ffbf38",width:64,height:64}` generates a real image; `{name:"empty.txt",type:"text/plain",size:0}` generates dummy bytes (up to 20 MB). File fields in fillForm accept fixture objects. Dummy bytes are not valid PDF or document content.

Tokens carry a `2.` version prefix (codec v2): field names map to short keys (see KEYS in runner.mjs), JSON is minified, deflate-raw compressed, then base64url encoded. The plan JSON itself still declares `"version": 1`; old `1.` tokens still decode (without the expect requirement). Never hand-encode. Decode restores readable names. Whole URL budget is 8000 characters by default, configurable with QA_URL_BUDGET; this is a conservative project budget, not a universal browser guarantee. Proxies/servers may impose smaller limits. Split plans rather than truncate. No credentials or secrets in URLs.

Manual Next highlights, then Act performs/checks. A step without an action (or `"action": "show"`) only highlights — the human looks, then advances; with `expect` it verifies visibility instead of acting. Highlighting scrolls the target into view, and the panel dodges to the farthest on-screen corner when a highlight lands behind it. Restart returns to the plan's start page at step 1 with results cleared; on a finished run Restart is the primary action. Autoplay uses the same phases, waits configured delay, continues on failure and records totals. Pause stops future phases; an in-progress action finishes. The Shadow DOM panel is draggable, keyboard movable (focus header, arrow keys), viewport-clamped, and persistent across same-tab/same-origin navigation. The plan token stays pinned in the URL for the whole run — the runner re-adds it after full navigations and history rewrites; Dismiss clears it. Paste a token or complete link under Config to replace the current flow. Copy the report before replacing a flow: storage holds the current flow only. Separate links never launch automatically.

Reports include full failed step definitions, error, URL and time. Session storage is per origin and tab, survives reload, and clears when the tab closes. Agents need access to that tab or the copied report. Full-page navigation checkpoints verify on reload; the app must load the runner on all destination pages. Browser-generated default behavior (trusted shortcuts, OS dialogs, pointer-driven sortable libraries, native file picker) cannot always be simulated; report limitations rather than claiming coverage. For time/role-dependent scenarios provide setup and separate links for the appropriate session; do not pretend DOM assertions test backend isolation.

## Writing clear flows

One PR is covered by one or more flows. Each flow is one user journey with a single purpose: its own plan (`id` and `title` name the flow) and its own link. Publish the links side by side; never chain flows or auto-open the next one.

- One action per step. Write each label as the observable outcome, not the gesture — "Save; the confirmation appears", not "Click save". The runner numbers steps, so labels must not start with a number.
- Set `start` to the feature page so the plan opens as close to the change as possible. Do not put sign-in steps in plans: state `Signed in as <role/email>` as a prerequisite instead. Only when authentication itself is under test, stage the form with a `show` step and let the human submit it.
- Ambiguous targets fail. If text matches several elements, pair `role` with `text` (e.g. `{"role":"button","text":"All time"}`) or use `aria-label`/`data-testid`.
- After a save that redirects, add a step that reopens the record before acting on it again.
- When the PR has validation or permission rules, include at least one negative path (the rejected action and its error) in the flow.
