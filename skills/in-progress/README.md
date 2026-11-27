# In Progress

Beta skills: public on purpose, feedback wanted, **not** shipped in the plugin. Promote a skill to a domain bucket (`medical/`, and future buckets) once it is stable.

- **[code-guidelines](./code-guidelines/SKILL.md)**: Flat, boring, explicit code style for writing and reviewing code; the project's `CODE_GUIDELINES.md` wins.
- **[setup-code-guidelines](./setup-code-guidelines/SKILL.md)**: Run `/setup-code-guidelines` or ask to "set up code guidelines": surveys a project, asks you about taste forks, and writes its `CODE_GUIDELINES.md`.
- **[qa-guide-wizard](./qa-guide-wizard/SKILL.md)**: Generate guided browser QA flows and backend verification instructions from PR changes, with compact clickable QA links and step failure reports. Runs setup when the project has none.
- **[setup-qa-guide-wizard](./setup-qa-guide-wizard/SKILL.md)**: Run `/setup-qa-guide-wizard` or ask to "set up QA guide wizard": installs the runner script in the app and writes its config doc.
- **[qa-challenge](./qa-challenge/SKILL.md)**: Challenge a change's assumptions, break it, and prove it recovers, with effort proportional to the harm.
- **[ui-sdk](./ui-sdk/SKILL.md)**: Build interfaces with `@ui-sdk/*` in React, Vue, Svelte, Solid or web components: composing its components, building missing behaviors from `@ui-sdk/core`, agent-ready interfaces via createAgent and WebMCP, and testing keyboard, focus, ARIA, server rendering and RTL.
