# In Progress

Beta skills: public on purpose, feedback wanted, **not** shipped in the plugin. Promote a skill to a domain bucket (`medical/`, and future buckets) once it is stable.

- **[code-guidelines](./code-guidelines/SKILL.md)**: Mandatory code guidelines for any project: guard clauses with no else, naming, service objects, workers, serializers, tests, errors, migrations, review conduct. Reads the project's `CODE_GUIDELINES.md` when present; setup surveys the code for good and bad patterns, resolves taste forks with the user — defaulting to simpler, less nesting, fewer comments — and generates it.
- **[qa-guide-wizard](./qa-guide-wizard/SKILL.md)**: Generate guided browser QA flows and backend verification instructions from PR changes, with compact clickable QA links and step failure reports. Self-configuring per project.
- **[ui-sdk](./ui-sdk/SKILL.md)**: Build interfaces with `@ui-sdk/*` in React, Vue, Svelte, Solid or web components: composing its components, building missing behaviors from `@ui-sdk/core`, agent-ready interfaces via createAgent and WebMCP, and testing keyboard, focus, ARIA, server rendering and RTL.
