# CODE_GUIDELINES.md format

The per-project file the [setup procedure](./SKILL.md#setup-initialize-a-projects-guidelines) generates. It is the merge of the universal rules in SKILL.md with this project's rulings: taste decisions the user chose, stack-specific rulings, and known conflicts. SKILL.md stays the base layer — this file records only what this project decided on top of it.

Keep it short: decisions, not the rulebook. Reference SKILL.md rule numbers instead of restating rules.

```markdown
# Code Guidelines — <project name>

How we code here: the [code-guidelines](https://github.com/mohammed-io/skills) rules apply, plus the rulings below. Where this file speaks, it wins. Generated <YYYY-MM-DD> by setup; re-run setup when conventions change.

## Taste decisions

Forks the survey found and the user resolved. One entry per decision: the fork, what was chosen, and the evidence that drove it.

- **<fork topic>** — chose `<option>` over `<alternative>`. Evidence: `<file:line>`. <One line of why.>

## Stack rulings

Concrete technology decisions the universal rules leave open. Same shape as taste decisions but pinned to this stack — e.g. which HTTP status format, which keys format, where 404s are handled, which serializer, which type checker, comment density per file type.

## Known conflicts

Code that contradicts a rule above or in SKILL.md. Never silently blessed; every entry carries a plan.

- `<rule violated>` — `<file:line>`: <what the code does>. Plan: refactor now | grandfather | refactor opportunistically. <One line of context.>

## Notes

Anything else an agent writing code here needs: frameworks covered by the rulings, tooling (linter/formatter/type checker) and how to run it, migration conventions beyond SKILL.md rule 21, etc.
```

Rules for maintaining it:

- **One door for decisions.** New taste decisions and stack rulings get added here, never re-litigated in PRs.
- **Evidence or it didn't happen.** Every entry names real code (`file:line`) or an explicit user choice.
- **Conflicts have plans.** A conflict without a plan is a violation waiting to spread.
- **Restraint.** If the codebase has no opinion on a fork yet, don't invent one — leave it out until setup or review surfaces it.
