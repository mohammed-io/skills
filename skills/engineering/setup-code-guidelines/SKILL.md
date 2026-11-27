---
name: setup-code-guidelines
description: Survey a project and write its CODE_GUIDELINES.md.
disable-model-invocation: true
---

# Setup Code Guidelines

Write the project's `CODE_GUIDELINES.md`: how code looks here, and how the user likes to write it. First load the `code-guidelines` skill: its rules are the baseline for this survey, and its "The project file" section decides what belongs.

1. **Survey before asking.** Read the user's stated preferences, then sample services, models, controllers, workers, tests, and UI, starting with code the user authored (`git log --author`). Sort each finding into:
   - **Convention**: adopt it. Existing convention beats generic taste.
   - **Conflict**: code breaking a rule or convention. The ruling goes in the file; the breaking code stays out.
   - **Taste fork**: valid approaches coexist.
   - **Unknown**: the code cannot answer.

   Done when every area is sampled and every finding sorted.
2. **Ask once**, in one batch: each fork side by side in real repo code with your recommendation, and each unknown. No preference means less nesting, fewer comments, smaller surface.
3. **Write** `CODE_GUIDELINES.md` in the project root from the template. It holds decisions only, each backed by code or a user choice. When the file already exists, ask before dropping a ruling about code, and report every other line you remove with where it belongs. Done when every ruling passes "The project file" and every snippet matches its cited file.
4. **Point to it** from `AGENTS.md` or `CLAUDE.md`: `Before writing or reviewing code, use the code-guidelines skill and read CODE_GUIDELINES.md.`

## Template

Use these parts and no others.

````markdown
# Code Guidelines: <project>

How code looks in this repo. The code-guidelines skill applies. This file wins where they differ.

Rulings bind new and changed lines. Existing code that differs is not precedent.

## <area>

### <pattern>

<the ruling in one or two sentences, with the reason when it is not obvious>

```<language>
<a few lines of real code>
```

`<path>` (`<symbol>`)
````
