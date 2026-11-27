---
name: code-guidelines
description: Flat, boring, explicit code style. Use when writing, refactoring, or reviewing any code, or when asked to "set up code guidelines".
---

# Code Guidelines

Write **flat, boring, greppable** code: reads top to bottom, cheap to change, named well enough to need few comments.

## Process

1. Read `CODE_GUIDELINES.md` in the project root if it exists. It wins over this skill.
2. Read every file that matches the task:
   - Ruby or Rails: [RAILS.md](RAILS.md)
   - Reviewing code or opening a PR: [REVIEW.md](REVIEW.md)
   - "Set up code guidelines": follow [/setup-code-guidelines](../setup-code-guidelines/SKILL.md) in place of steps 3 and 4
3. Apply the rules to the code you write or review. Leave formatting to the linter, and report breaks in untouched code instead of fixing them.
4. Done when every changed hunk passes every rule. Between two options that both pass, take less nesting, fewer comments, smaller surface.

## The project file

`CODE_GUIDELINES.md` shows **how code looks** in one project. Every entry, whether written at setup or added later:

- is a pattern a reviewer can pass or fail from the diff;
- adds to this skill and the linter: a choice they leave open, or a stricter or different one;
- shows a short real snippet where one exists, cited as `path` (`symbol`);
- binds new and changed lines.

Product and design rules live in the design docs, PR and QA steps in the PR docs, and debt and plans in the issue tracker.

## Flow

- **Guard first.** Edge cases exit early; the happy path stays unindented. After `return`, `throw`, or `raise`, continue without `else`.
- **Two levels** of nesting at most. For a third, extract or invert.
- **Name the condition.** A multi-part condition becomes a named boolean or predicate; a magic value becomes a named constant.
- **Ternaries select, `if` controls.** A ternary yields one value on one line.
- **One return per state.** Each screen state early-returns its whole render. Map key to value with a lookup or `case`.
- **Split on complexity.** A complexity warning, or a branching method past ~10 lines, means extract; keep the check enabled.

```ts
// no
if (order) {
  if (order.total > 100 || order.isDigital) {
    return 0
  } else {
    return 5
  }
}
return 0

// yes
const FREE_SHIPPING_ABOVE = 100
const shipsFree = (order: Order) => order.isDigital || order.total > FREE_SHIPPING_ABOVE

if (!order) return 0
if (shipsFree(order)) return 0

return 5
```

## Shape

- **Deep modules.** Small interface, much behaviour behind it. Callers never see storage details; correct use is the easy use.
- **One file, one job**, named for it. A name needing `Utils` or `And` means split.
- **Today's scenario only.** When in doubt, leave it out.
- **Explicit over magic.** Skip metaprogramming and call-by-string. Repeat data; extract repeated logic.
- **Thin edges.** Controllers, handlers, and workers parse, call, respond. Logic lives in verb-named services. One serializer owns each response shape.
- **Named arguments** in public APIs: keywords or an object.

## Names and comments

- Domain words that add meaning beyond the type: `outboundFlight`, not `flight1`. Spell them out.
- Booleans read as sentences (`isPaid`, `canEdit`), functions are verbs, constants state meaning.
- Comments say **why**. Public helpers get a short doc comment.
- `TODO(owner, date, ticket)`.

## Failure

- **Impossible states unrepresentable.** Enums and unions over booleans and strings, few nilables, exhaustive branches that raise on the unknown.
- **One transition method** changes state; states are typed constants.
- **Results for expected failures, exceptions for the unexpected.** Named error classes, handled at the boundary; cleanup in `ensure` or `finally`.
- **Fail fast.** Handle an error or let it raise. A temporary soft assert carries a TODO.
- **Actionable errors:** what to do, the offending data (no PII), structured metadata.

## Tests

- Tests sit beside their code, named as behaviour sentences, with `when` for edge cases. Call the public API.
- A new test **fails without the change**.
- Cover realistic scenarios, errors and their messages. Integration first, unit for tricky parts.
- Fake data; stub only at module boundaries, as a last resort. Assert outcomes someone cares about, not call counts.
- Deleting a test needs a stated reason.
