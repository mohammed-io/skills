---
name: improve-code-guidelines
description: Surgically improve the code-guidelines skills in your skills repo, on code shape only.
argument-hint: "[feedback, project path, or skills repo path]"
disable-model-invocation: true
---

# Improve Code Guidelines

Surgically improve the `code-guidelines` and `setup-code-guidelines` skills at their source. The one subject is **shape**: what a reader can see in source code.

## The shape test

A line earns its place when it says what code looks like, or how to learn that from a project. A code rule passes when you can write two short samples for it: one that follows it and one that breaks it.

- **Shape:** control flow, structure, naming, types, signatures, file and module boundaries, comments, and the written form of error handling, logging, data access and tests.
- **Elsewhere:** review etiquette, PR and release steps, QA, rollout, product and design rules, backlog and status.

Frontmatter, headings and pointers that the two skills need in order to run also stay.

## 1. Locate the source

The skills repo path is stored in `~/.config/improve-code-guidelines/repo`. A repo path in the arguments wins. A valid path is a git work tree holding `skills/**/code-guidelines/SKILL.md`. When the path is missing or invalid, ask the user for it, validate the answer, and write it to that file.

In the repo:

- Read its `AGENTS.md` or `CLAUDE.md`.
- Check `git status`. Ask before touching uncommitted changes in either skill folder.
- Fetch, then fast-forward. Report a diverged branch and stop.
- Find both skill folders by name; they move between directories.

Done when both folders are located and current.

## 2. Collect findings

Read every Markdown file in both folders. A finding comes from:

1. **Feedback:** the arguments, and corrections the user made in this conversation.
2. **Drift:** copies installed in the current project (`.agents/skills/`, `.claude/skills/`) or in a project named in the arguments. Take a local edit that holds for any project. The project's git history and `skills-lock.json` separate local edits from a copy that is merely old.
3. **Audit:** each line that fails the shape test, allows two readings, contradicts or repeats another line, changes nothing an agent would do by default, or points at something missing. Use the `writing-for-agents` skill when it is available.

Record each finding as `file:line`, the failed check, and the smallest fix.

Done when every line of both folders has a verdict: keep, or a finding.

## 3. Operate

- Apply the smallest edit that clears each finding. All other lines stay byte for byte.
- A new rule comes from feedback or drift. The audit only cuts and sharpens.
- Edit the two skill folders, plus any file the repo's rules require for that change.
- Ask first, in one batch, before reversing a rule or deleting a whole file or section.

When there are no findings, say so and leave the repo unchanged.

## 4. Prove

- Every hunk in `git diff` traces to one finding. Undo the rest of your own edits.
- Every added or reworded code rule has its pass and fail samples. Rework or drop one that has none.
- Every relative link resolves.
- Run the repo's validation for any manifest you touched.

## 5. Ship

Report each change as file, before, after and reason, with the two samples for each reworded rule. Ask whether to commit and push. On yes, commit only the files you changed, in the repo's commit style, and push. Then tell the user which installed copies still need a reinstall.
