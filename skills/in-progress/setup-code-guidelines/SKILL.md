---
name: setup-code-guidelines
description: Survey a project and write its CODE_GUIDELINES.md.
disable-model-invocation: true
---

# Setup Code Guidelines

Create the project's `CODE_GUIDELINES.md`. First load the `code-guidelines` skill: its rules are the baseline for this survey.

1. **Survey before asking.** Sample services, models, controllers, workers, tests, and UI. Sort each finding, with `file:line`, into:
   - **Good style**: adopt it. Existing convention beats generic taste.
   - **Conflict**: code breaking a rule. Always record it.
   - **Taste fork**: valid approaches coexist.
   - **Unknown**: the code cannot answer.

   Done when every area is sampled and every finding sorted.
2. **Ask once**, in one batch: each fork side by side in real repo code with your recommendation, each unknown, and a plan per conflict. No preference means less nesting, fewer comments, smaller surface.
3. **Write** `CODE_GUIDELINES.md` in the project root. Decisions only, each backed by code or a user choice. Leave undecided topics out.
4. **Point to it** from `AGENTS.md` or `CLAUDE.md`: `Before writing or reviewing code, use the code-guidelines skill and read CODE_GUIDELINES.md.`

## Template

```markdown
# Code Guidelines: <project>

The code-guidelines skill applies. This file wins where they differ.

## Rulings
- **<topic>**: <chosen> over <alternative>. `<file:line>`. <why>

## Conflicts
- **<rule>**: `<file:line>`. Plan: refactor now | grandfather | refactor on touch.

## Tooling
- <linter, formatter, type checker, and test commands>
```
