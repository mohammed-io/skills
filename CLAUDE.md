# CLAUDE.md

Skills-first repo, modeled on [mattpocock/skills](https://github.com/mattpocock/skills). The `skills/` tree is the source of truth.

## Buckets

- `skills/engineering/`: promoted — ships in the plugin
- `skills/medical/`: promoted — ships in the plugin
- `skills/in-progress/`: beta, public on purpose, not shipped
- `skills/skill-self-improvement/`: skills that improve other skills here, not shipped
- `skills/misc/`: kept but rarely used, not promoted
- `skills/deprecated/`: retired, kept for reference only

## Rules

- Only skills in promoted buckets appear in `.claude-plugin/plugin.json`'s `skills` array. Skills in `in-progress/`, `skill-self-improvement/`, `misc/`, and `deprecated/` must not appear there or in the top-level README's promoted lists.
- Every bucket folder has a `README.md` listing each skill with a one-line description, linked to its `SKILL.md`.
- Deprecating a skill: move it to `skills/deprecated/`, add a deprecation note at the top of its `SKILL.md` and a line in `skills/deprecated/README.md`, and remove it from `plugin.json`.
- After touching either manifest, validate with `claude plugin validate .`. The one expected warning is `root: CLAUDE.md at the plugin root...`: intentional, CLAUDE.md is repo-dev context, not plugin payload (same layout as mattpocock/skills).
