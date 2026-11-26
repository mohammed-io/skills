---
name: code-guidelines
description: Mandatory code guidelines for all projects unless the project declares its own. ALWAYS read and enforce whenever writing, editing, refactoring, or reviewing any code — every feature, bugfix, test, migration, or PR — even when the user doesn't mention style. Reads the project's CODE_GUIDELINES.md when present (project rulings win); run setup ("setup code guidelines") to survey the code for good and bad patterns, resolve taste decisions with the user — defaulting to simpler, less nesting, fewer comments — and generate one. Defines the required shape of all code: guard clauses with no else, naming, service objects, workers, serializers, tests, errors, migrations, and review conduct.
---

# Code Guidelines

Goals: linear logic, minimal nesting, low perceived complexity, easy to change later, names that make comments unnecessary.

When a rule and "clever" code conflict, the rule wins. When two approaches are otherwise equal — a pure matter of taste — pick the simpler one: less nesting, fewer comments, smaller surface.

Formatting, quoting, and ordering are the linter's job (rubocop, prettier, oxlint) — configure the tool, don't debate it. This file covers only what linters can't check.

## Project guidelines: CODE_GUIDELINES.md

If `CODE_GUIDELINES.md` exists in the project root, read it **before** applying any rule below. It is the project's merged guidelines: the universal rules as applied here, the taste decisions the user made during setup, and stack-specific rulings. Where it adds to these rules, follow both; where it contradicts this file, CODE_GUIDELINES.md wins for that project. No project file? These rules apply as-is. Create one with the setup procedure when a project wants its own decisions recorded.

## Setup: initialize a project's guidelines

When asked to set up guidelines ("setup code guidelines", "init code guidelines"):

1. **Survey the codebase before asking anything.** Sample representative files — services, models, controllers, workers, serializers, tests, frontend components. Collect evidence with file:line references, and classify into four buckets:
   - *Good style in use* → adopt it. Existing conventions beat generic taste; record them as rulings.
   - *Violations* — code contradicting a rule here: deep nesting, else-after-return, bare-string states, magic numbers in branches, uncommented complexity disables. List each with evidence and the rule it violates. Never silently bless a violation into the project guidelines.
   - *Taste forks* — places where two or more valid approaches coexist or could apply: ternary vs early return, result objects vs exceptions, comment density, test naming, `case` vs hash lookup, extraction vs repetition. These need a human choice.
   - *Unclear or absent* — anything the code can't answer: which languages/frameworks the rules apply to, serializer/test/type-checker choices. These become the user questions.
2. **Resolve taste forks with the user.** For each fork, present the options side by side with real code from the repo, state the default recommendation, and ask which they prefer when it is genuinely a matter of taste. The tiebreaker when the user has no preference: **the simpler option — less nesting, fewer comments, smaller surface.** Never ask about something the survey already answered; batch the questions into one pass.
3. **Write `CODE_GUIDELINES.md` in the project root**, following [CODE-GUIDELINES-FORMAT.md](CODE-GUIDELINES-FORMAT.md): adopted conventions, resolved taste decisions (option chosen + evidence), stack-specific rulings, and a **Known conflicts** section listing violating code with evidence and the agreed plan (refactor now / grandfather / refactor opportunistically).
4. **Keep CODE_GUIDELINES.md short.** It records *decisions*, not the rulebook — this skill remains the base layer. Re-run setup when the project's conventions change.

## 1. Guard clauses — no `else` after `return`

Handle invalid, empty, and edge cases first and exit early. The main path then reads top-to-bottom at zero indentation. Never write `else` after a `return`, `throw`, or `raise`.

Bad:

```ts
function shippingCost(order) {
  if (order === null) {
    return 0
  } else {
    if (order.isDigital) {
      return 0
    } else {
      if (order.total > 100) {
        return 0
      } else {
        return 5
      }
    }
  }
}
```

Good:

```ts
function shippingCost(order) {
  if (!order) return 0
  if (order.isDigital) return 0
  if (order.total > 100) return 0

  return 5
}
```

Ruby reads the same:

```ruby
def shipping_cost(order)
  return 0 if order.nil?
  return 0 if order.digital?
  return 0 if order.total > 100

  5
end
```

**Nesting budget: 2 levels.** If you need a third level of indentation to express a case, extract a function or invert the condition into a guard. An `else` is only acceptable when both branches are symmetric one-liners with no early exit (`if x then a else b end` / `x ? a : b` territory).

## 2. Named predicates instead of inline conditionals

If a condition needs a comment to understand, give it a name. One-line predicate functions and type guards make branches read like sentences and let the type system narrow for you.

Bad:

```ts
if (res.status >= 200 && res.status < 300 && res.body?.items?.length > 0) {
  render(res.body.items)
}
```

Good:

```ts
const isSuccess = (res: Response): res is SuccessResponse => res.status >= 200 && res.status < 300
const hasItems = (res: SuccessResponse) => res.body.items.length > 0

if (isSuccess(res) && hasItems(res)) {
  render(res.body.items)
}
```

For results with distinct shapes, model them as a union of variants and branch on the variant — then impossible states are unrepresentable (a success variant has no error field; an error variant has no data).

## 3. Compute-then-branch; name your constants

Extract complex conditions into booleans *before* the branch, and give magic numbers/strings a name at the top of the file. The branch site should state intent, not arithmetic.

Bad:

```ts
if (!(user.role === 'guest' || Date.now() - user.createdAt < 86400000 * 3)) {
  sendReminder(user)
}
```

Good:

```ts
const TRIAL_MS_PER_DAY = 86_400_000
const TRIAL_LENGTH_DAYS = 3

const isGuestOrTrialing = !user || user.role === 'guest' || ageInDays(user.createdAt) < TRIAL_LENGTH_DAYS

if (isGuestOrTrialing) return
sendReminder(user)
```

Naming conventions:
- Booleans read as sentences: `isPaid`, `hasItems`, `shouldFetch`, `canEdit`.
- Functions are verbs: `fetchLatestVersion`, `cleanParams`.
- Constants are `SCREAMING_SNAKE_CASE` and named after *meaning*, not value.
- Variables hold the *domain* word, not the type: `remainingTime`, not `data2`.
- A name must add information beyond the type we can already see: `outboundFlight` and `inboundFlight`, never `flight1`/`flight` or `foo`. If the name is just the type name, it says nothing.
- No obscure acronyms or ambiguous abbreviations. Brevity is nice-to-have; understanding is a must — names exist to minimize time-to-understanding.

## 4. Ternaries select values; `if` handles flow

A ternary must produce a value and fit on one line. The moment a ternary has side effects, nesting, or needs scrolling — it's a statement, use `if`.

Bad:

```ts
const label = loading ? '…' : error ? (retryable ? 'Retry?' : 'Failed') : items.length > 0 ? `${items.length} items` : 'Empty'
```

Good:

```ts
if (loading) return <Spinner />
if (error) return <ErrorState retryable={retryable} />
if (items.length === 0) return <EmptyState />

return <ItemList count={items.length} />
```

## 5. Flat render branches — one screen state at a time

Model screen states with named values (an enum, not booleans and strings scattered around), and early-return one complete branch per state. No ternary pyramids inside JSX.

Bad:

```tsx
return (
  <Layout>
    {state === 'error' ? <ErrorView /> : state === 'success' ? (loading ? <Spinner /> : <Data data={data} />) : <Form />}
  </Layout>
)
```

Good:

```tsx
if (state === State.ERROR) return <Layout><ErrorView /></Layout>
if (state === State.SUCCESS) return <Layout>{loading ? <Spinner /> : <Data data={data} />}</Layout>

return <Layout><Form /></Layout>
```

For value lookups (icon by key, label by status), prefer a plain object/Record over a switch, and a switch (one `return` per case, no fallthrough) when the mapping involves logic.

## 6. Small files, one job; comments explain why

- One primary export per file, file named after what it does (`shipping_cost.rb`, `cleanParams.ts`). If the file name needs an "And" or "Utils" to be accurate, split it.
- Public helpers get a short doc comment: what it returns, non-obvious inputs.
- Comments explain **why**, never **what**. If a comment restates the code, delete the comment. Keep the ones that record intent: "randomized to spread load", "reset first to avoid stale state", links to specs or RFCs.
- TODOs carry the seeds of their own destruction — owner, date, and a ticket link, so they surface later instead of rotting: `// TODO(mohammed, 2026-11-05, LIN-123)`. A bare `// TODO: fix this` is not a TODO, it's a hope.
- Tests live next to the code they cover and are named after behavior.

## 7. Service objects — controllers stay thin (Ruby)

Business logic lives in `Namespace::Verb` classes with a default `def call` entry point or it might have other methods too. A controller action parses params, calls the service, renders the result — nothing else.

Bad:

```ruby
class OrdersController < ApplicationController
  def create
    order = current_user.orders.build(order_params)
    order.total = order.items.sum(&:price)
    order.apply_discount if current_user.premium?
    PaymentGateway.charge(order)
    order.update(state: 'placed')
    render json: order
  rescue GatewayError
    render json: { error: 'payment failed' }, status: 402
  end
end
```

Good:

```ruby
class OrdersController < ApplicationController
  def create
    result = Orders::Place.call(user: current_user, params: order_params)

    if result.success?
      render json: OrderSerializer.render(result.result), status: :created
    else
      render json: result.api_errors, status: result.api_errors.status_code
    end
  end
end

module Orders
  class Place
    def call(user:, something:)
      # orchestration only — each step is a private method below
    end
  end
end
```

Service names are verbs: `Place`, `Fetch`, `Create`, `Check`. If you can't name it with a verb, it's probably a model concern, not a service.

## 8. Linear happy path; typed errors at the boundary

The body of a service reads as a flat sequence of steps. Preconditions are one-line guards. Each failure mode is a named error class, routed by `rescue` at the bottom; `ensure` owns cleanup. The happy path never indents to handle failure.

```ruby
class FailureError < StandardError; end
class NoTrackingError < StandardError; end

def self.call(shipment:)
  return if shipment.state == Shipment::State::Shipped
  raise Errors::ValidationError, 'invalid_state' if shipment.state != Shipment::State::Pending

  acquired_lock = Locks.acquire_for_records([shipment], ttl: 2.minutes.to_i)
  return if !acquired_lock

  reserve_stock!(shipment)
  charge_payment!(shipment)
  shipment.transition_state!(new_state: Shipment::State::Shipped)
rescue NoTrackingError
  shipment.transition_state!(new_state: Shipment::State::Unrecognized)
rescue FailureError => e
  shipment.fail!(message: e.message)
ensure
  Locks.release_for_records([shipment])
end
```

Rules of thumb:
- `return if` / `raise ... if` guards first; main logic after.
- One error class per *meaningful* failure mode, not one for everything.
- `rescue` at the boundary translates errors into states or responses; steps in the middle just `raise`.
- `ensure` for locks, connections, temp files — never scattered `finally`-style cleanup.

## 9. Result objects and named states

Expected failures cross layers as a result object, not an exception: `result.success?`, `result.result`, `result.api_errors`. Exceptions are for unexpected failures and precondition violations. Renderers branch on the result — they never re-derive success from nil-checks.

States are typed constants (`Shipment::State::Pending`), never bare strings, and they change through a single transition method (`transition_state!`). If a state must move only from `Pending` to `Shipped`, that rule lives in one place.

## 10. `case` as an expression; predicates end in `?`

Use `case`/hash lookups to *select a value*, assignment happens once, each branch returns:

```ruby
icon = case status
       when Order::State::Paid    then 'check'
       when Order::State::Pending then 'clock'
       else                            'cross'
       end
```

Predicates read as sentences and guard their own edge cases first:

```ruby
def self.requires_review?(order)
  return false if order.nil?
  return false if order.country_code.blank?

  REVIEW_REQUIRED_COUNTRIES.include?(order.country_code)
end
```

In loops, skip-lists keep the body flat — `next if` before the work, not `unless` wrapping it:

```ruby
orders.each do |order|
  next if TERMINAL_STATES.include?(order.state)

  process!(order)
end
```

Query conditions belong in model scopes, not built inline in controllers: `current_user.orders.active_during(30.days)` — the controller shouldn't know the SQL.

## 11. A complexity disable is a decomposition request

`# rubocop:disable Metrics/CyclomaticComplexity` (AbcSize, MethodLength, PerceivedComplexity) is not a style choice — it marks a method that is secretly several methods. When a complexity metric fires: extract private step methods, split by branch into sibling service objects, or replace the branch with a lookup. Narrow, justified disables are allowed only for non-complexity cops with a reason comment.

A method over ~10 lines that handles multiple branches is almost always two methods: split it before adding the next branch.

## 12. Keyword arguments in every public API

Public methods (services, models, workers) take keyword arguments — never positional, never a bare options hash. Call sites then read without opening the definition, and booleans can't hide in the middle of an argument list.

Bad:

```ruby
Orders::Place.call(current_user, true, nil)
```

Good:

```ruby
Orders::Place.call(user: current_user, express: true, promo_code: nil)
```

Use the trailing shorthand at call sites when the variable name matches: `CheckForFraud.call(user:)`. Private step methods may use positional args when the meaning is obvious from a short list.

## 13. Boring, explicit, greppable code

Prefer plain repetition over hidden abstraction. A 20-branch `case` written out plainly beats a registry built with `const_get` and convention-over-configuration. No `method_missing`, no `send` with constructed strings, no mini-DSLs.

The payoff is grep-ability: `grep State::Pending` must surface every place that behaves differently for pending. Magic scatters knowledge; explicitness concentrates it. Extract a method when *logic* repeats; tolerate repetition when only *data* differs.

## 14. Workers are couriers (Rails)

A background worker loads what it needs, guards cheap exits, and delegates to a service object. It contains no business logic. `sidekiq_options` sit at the top next to a why-comment for non-obvious choices.

```ruby
module Shipments
  class DispatchWorker < ApplicationWorker
    # Retry 0: the client surfaces the failure immediately; a stale retry would double-charge.
    sidekiq_options retry: 0

    def perform(shipment_id)
      shipment = Shipment.find(shipment_id)
      return if shipment.discarded?

      Shipments::Dispatch.call(shipment:)
    end
  end
end
```

One worker per job type, named after what triggers it (`...Worker`), queue config explicit.

## 15. Serializers own the JSON shape

Every API response goes through a `ModelSerializer` — never `as_json`, never hand-built hashes in controllers. The serializer is the single place that decides field names, visibility, and views.

```ruby
class ShipmentSerializer < Blueprinter::Base
  identifier :id
  field :status
  field :tracking_url

  view :show do
    field :events
  end
end
```

Controllers render `ShipmentSerializer.render(shipment, view: :show)`. Adding a field to the API means touching one file.

## 16. Tests describe behavior, not implementation

`it` descriptions are sentences a product owner would nod at, with `when` for edge cases. `describe '#method'` for instance methods, `.method` for class methods. Tests call the public API the way real callers do — same keyword arguments — and stub at module boundaries, never deep internals.

```ruby
describe '#total' do
  it 'returns zero when the cart has no items' do
    expect(cart.total).to eq(0)
  end

  it 'applies the discount when the user is premium' do
    user = create(:user, :premium)
    cart = create(:cart, user:, items_count: 2)

    expect(cart.total).to eq(180)
  end
end
```

Conventions: factories over hand-built records, `travel_to` for anything time-based, one behavior per `it`, no shared state between tests. Frontend matches: behavior-named `describe`/`it`, assert through exported functions and rendered output.

Rigor rules:
- **Falsify your tests**: a new test must fail without the code change. If it passes either way, it tests nothing.
- Tests mirror **plausible production scenarios**, not whatever is most convenient to construct.
- Assert **error conditions and error messages**, not just happy paths — good error messages are product surface.
- Review assertions skeptically: don't assert whatever the current behavior happens to be, and delete asserts nobody cares about (mock call counts, load counts) — they create a false sense of coverage.
- **Stubbing is a last resort.** Every mock diverges the test from production behavior. Fake the *data* (unlikely to change) instead of stubbing *callsites* (likely to change); prefer data fakes, fake services, or a better abstraction boundary.
- Integration/functional tests come first — they test what customers experience; unit tests harden the tricky parts.
- Treat deleted tests with suspicion: removal needs a reason as much as addition does.

## 17. Typed signatures on public methods

Public service and model methods carry Sorbet signatures (`sig { params(...).returns(...) }`); constants use `T.let` with a type. Private step methods get sigs when the types aren't obvious. Don't fight the checker with `T.untyped` — if you can't type it, the design is probably wrong (see rule 13).

## 18. Constrain what can happen; fail fast

A code path or value that *looks* possible but isn't is a red herring at best, a future bug at worst. Use the type system and runtime checks to make impossible states unrepresentable and impossible paths unexecutable:

- Enums over non-extensible booleans. A `boolean` invites a third case tomorrow; an enum makes the compiler/listing enumerate them.
- Exhaustive `case` with an explicit `else raise` — new states break loudly instead of silently falling through.
- As few nilable types as possible. Every `T.nilable`/`?` multiplies the branches every caller must handle. Prefer an empty-state object over nil.
- **Fail fast on impossible input**: raise on invalid states early and close to the source, never propagate garbage hoping someone downstream checks.
- **No permanent soft asserts.** Rescuing an error without handling it doesn't fix it — it relocates it to the error tracker where nobody looks. A soft assert is temporary by definition: ship it with a TODO (owner, date, ticket) to convert it into a hard check.

## 19. Error messages matter

Error messages are product surface and debugging surface at once:

- **Actionable**: say what to do about it, not just what's wrong. `'invoice must be unpaid before refunding — check invoice.state'`, not `'invalid invoice'`.
- **Echo the offending data** so the reader can debug without reproducing (mind PII before logging user content).
- **Structured metadata** as key/value pairs alongside the message, so logs and error trackers stay filterable: `{ order_id:, state:, attempt: }`.

## 20. Build for today's scenarios; leave it out when in doubt

- No speculative features, no half-built abstractions, no names chosen for how something *might* be used someday. Code not focused on today's scenario is done poorly by definition — but write it so tomorrow's scenario can slot in without a rewrite.
- Abstractions err on the side of exposing **less**. Adding is easy; removing is politics.
- Don't leak storage into the programming model: callers shouldn't know a field is a JSON blob, a serialized enum, or nullable at the DB level. Wrap it — methods that handle the NULL/blank cases give callers one safe door.
- Build **pits of success**: make the correct use the easiest use, so someone who has never read the internals can't easily misuse the abstraction.

## 21. Rails migration safety

Schema changes are one-way doors under traffic; stage them:

- Never add a `null: false` requirement until you've verified in production data that all existing and in-flight rows satisfy it (add the column nullable → backfill → then constrain in a later migration).
- Never un-require a column until it is first made nullable.
- For changing data shape: double-write (write both old and new), backfill, migrate reads, then drop the old — reads and writes decouple so any step can roll back.
- Deploy order counts: ship the code that tolerates both shapes before the migration that changes the shape.

## Code review & PRs

Reviews are high-empathy, low-shame, and highly leveraged. They exist to prevent bugs *in perpetuity* — via tests and conventions — not to catch bugs one PR at a time, and to keep code high-information and low-maintenance. Style nits belong to the linter, not the reviewer.

Giving feedback:
- Assume the author is reasonable and well-intentioned. Rigor doesn't scale down with seniority — ask questions when unsure what or why.
- Acknowledge the good, especially on high-effort PRs. Caveat opinions ("my initial reaction is…"), phrase uncertainty as questions, use `nit:`/`WDYT?` for non-blocking points, and take nuanced disagreements to a call.
- Be a facilitator: approve once only non-blocking feedback remains; respond quickly to follow-up reviews; support feedback with links (code, docs, tickets, data) rather than assertion.
- Mark **meta-feedback** as such — valuable over time but not required for this PR. Follow-ups may ship in a second PR, but never by skipping tests or safety, and never as bare TODOs.
- Answer questions in the code, not in the PR: evergreen knowledge belongs in why-comments and persistent links (tickets, docs), never only in chat.

Writing the PR:
- Small feature sets. Mixed-purpose PRs are hard to scrutinize — separate behavior changes from renames and refactors (refactors must not affect tests). If mixed anyway, structure commits and comments to guide the reviewer.
- The title sets context for someone hunting a regression a year later. The description shows the user scenarios (and non-scenarios), screenshots or command output, and a **reproducible test plan** — commands or steps. "Existing tests" is not a test plan.
- Tests are the best documentation; review them with the same care as production code.

Staying push-safe:
- Assume the PR may need to be rolled back by someone else on the team. Small, single-purpose PRs revert cleanly; tangled ones don't.
- Decouple rollout from deploy — feature flags let you turn things on deliberately. Tests cover both flag on and off.
- Ship the service change first, the UI (or caller) that uses it in a separate PR.
- The rollout/monitoring plan is reproducible: links to flags, dashboards, and stated percentages.

## Review checklist

- [ ] No `else` after `return`; guard clauses handle edges first
- [ ] Nesting never exceeds 2 levels
- [ ] Conditions with > 1 concept are extracted into named booleans/predicates
- [ ] No magic numbers or bare status strings in branches
- [ ] Ternaries are one-line value selections only
- [ ] Render branches are flat, one per state
- [ ] Booleans/functions/constants follow naming conventions
- [ ] Comments say why, not what
- [ ] Business logic in service objects; controllers parse → call → render
- [ ] Happy path is linear; failures route through named error classes at the boundary
- [ ] Expected failures use result objects; states are typed constants with one transition door
- [ ] `case`/hash selects values; predicates end in `?` and guard edges first
- [ ] No complexity-metric `rubocop:disable` — the method was split instead
- [ ] Public APIs use keyword arguments; call sites use trailing shorthand
- [ ] No metaprogramming or `send`-by-string — explicit repetition over hidden abstraction
- [ ] Workers only load, guard, and delegate; logic is in service objects
- [ ] JSON shapes come from serializers only — no `as_json`, no hashes in controllers
- [ ] Tests are behavior sentences, use factories, and call the public API
- [ ] Public methods have Sorbet sigs; no new `T.untyped`
- [ ] Names add meaning beyond the type; no obscure abbreviations
- [ ] TODOs have owner, date, and ticket link
- [ ] Impossible states unrepresentable (enums, exhaustiveness, minimal nilables); no permanent soft asserts
- [ ] Errors are actionable, echo the bad data, carry structured metadata
- [ ] New tests fail without the change; stubbing used only as a last resort
- [ ] No speculative generality; abstractions expose the minimum
- [ ] Migrations staged: nullable → backfill → constrain
- [ ] PRs are single-purpose with a reproducible test plan; rollout decoupled from deploy
