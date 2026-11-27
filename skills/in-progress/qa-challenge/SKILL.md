---
name: qa-challenge
description: Challenge a change's assumptions, break it, and prove it recovers. Use when planning QA for a change, stress-testing a PR or feature, or asked what could go wrong.
---

# QA challenge

**Effort follows harm.** Rank the change by the worst realistic outcome: lost or corrupt data, money, wrong access, messages to real people, a blocked user, cosmetic. Spend attacks from the top. A copy or style change needs one look, not this process.

## 1. Challenge assumptions

Name up to three things that must be true for the change to work, that the code does not enforce. Typical ones: this field is always set, this runs once, the other service answers, old records look like new ones, only this role gets here.

For each, give evidence (`file:line`, query, run) or an attack that would disprove it. Done when each is **proven**, **disproven**, or an **open question** for the author.

## 2. Break

Pick only attacks the diff exposes, usually three to six:

| Exposed by | Attack |
| --- | --- |
| Input | empty, huge, negative, unicode, wrong type |
| Permission | signed out, wrong role, another organization's id |
| State | wrong status, deleted record, stale tab |
| Writes | double submit, retry, replayed webhook, two actors at once |
| Dependency | down or slow, failure between two writes |
| Stored data | records from before the change, nulls |
| Interrupt | refresh, back, offline mid-action |
| Shared code | other callers of the changed function, schema or contract |

Write each expectation before running it. Name serious attacks you skipped, with the reason.

## 3. Recover

A break is only half checked until recovery is. After each:

1. The user is told what happened and what to do.
2. Stored data is unchanged, or complete and consistent.
3. Retrying succeeds, without a duplicate.

When it does not recover, give the repair (revert, rerun a job, fix rows) and say whether it was tried.

## 4. Report

Worst harm first: steps to reproduce, expected, observed, recovery. A finding needs a run that shows it, reproduced twice; anything else is an open question. Report problems; fix only when asked.

Run on local or preview, never production.
