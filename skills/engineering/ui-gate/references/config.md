# `ui-gate.config.mjs`

At the project's root, a default export. An absent required key, an unknown key or a value looser than allowed stops the gate.

## Top level (all required)

| Key | Value |
| --- | --- |
| `tools.playwright` | Path to a `package.json` from which `playwright` resolves |
| `tools.parser` | Same for `@babel/parser`; needed when there are `sourceRules` |
| `tools.impeccable` | Optional detector path. Default: `$IMPECCABLE`, then `~/.claude/skills/impeccable/scripts/impeccable` |
| `ui` | `{ include: [RegExp], exclude: [RegExp] }`: which files are UI, as paths from the root |
| `stories` | `null`, or `{ dir }`: the Storybook package folder |
| `surfaces` | `{ <name>: surface }`, one per app or front end |
| `errorHeadings` | `<h1>` texts of this project's error screens, added to the built-in ones |
| `sourceRules` | Checks on changed source files, `[]` if none |
| `renderRules` | Checks in the rendered page, `[]` if none |
| `exceptions` | Accepted detector findings, `[]` if none |

RegExps take no `g` or `y` flag.

## Surface

| Key | Value |
| --- | --- |
| `widths` | Required. Two or more viewport widths, the narrowest 320 or less |
| `photograph` | Required. The width that is pictured and scanned by the detector |
| `design` | Required. Path of the design doc the detector reads, or `null` |
| `height` | Default 844 |
| `tapTarget` | Default 44 (WCAG 2.5.5). Never below 24. Under 44 needs `tapTargetReason` |
| `colorSchemes` | Default `["light", "dark"]`. One scheme needs `oneSchemeReason` |

## Source rule

```js
{ name: "no-alert", files: /^src\/.*\.tsx$/, node: (node) =>
  node.type === "CallExpression" && node.callee.name === "alert" ? "use a toast" : undefined }
```

`node` is called with every Babel AST node of each changed UI file that `files` matches, and `{ file, text(node) }`. Return a message to fail.

## Render rule

```js
{ name: "no-marquee", surfaces: ["web"], check: () =>
  window.uiGate.elements().filter((e) => e.matches("marquee")).map((e) => window.uiGate.name(e)) }
```

`check` runs inside the page, so it must be an arrow function that uses nothing from outside itself. It returns a list of messages. `window.uiGate` gives `elements()` (visible, not `aria-hidden`), `isVisible`, `ancestors`, `name`, `viewport` and `TOLERANCE`.

## Exception

```js
{ antipattern: "low-contrast", snippet: "text #ffffff on #ff6600", reason: "Why, and who approved it", surfaces: ["web"] }
```

Only impeccable findings can be excepted. `snippet` is at least 12 characters of the finding; `surfaces` is optional. The built-in page checks have no exceptions.
