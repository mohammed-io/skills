# Review and PRs

## Reviewing

- Cite each break: `file:line`, rule, fix. Review tests as hard as production code.
- Block on bugs, missing tests, safety, and rule breaks. Mark the rest `nit:` or ask a question.
- Assume good intent, note what is good, label opinions, link evidence.
- Mark meta-feedback as not required. Follow-ups never defer tests or safety.
- Lasting answers go in code comments or tickets.

## Opening a PR

- **Single purpose.** Refactors and renames ship apart from behaviour changes and leave tests untouched.
- Title findable a year later. Description: scenarios and non-scenarios, screenshots or output, and a test plan of commands or steps ("existing tests" is not one).
- **Revertable** by a teammate. Ship the service before its caller.
- Feature flags separate rollout from deploy; test both states. Link flags, dashboards, and rollout percentages.
