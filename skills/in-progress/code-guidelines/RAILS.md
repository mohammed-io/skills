# Ruby and Rails

## Services

`Namespace::Verb` classes with a `call` entry point and keyword arguments. Steps are private methods. Expected failures return a result (`success?`, `result`, `api_errors`).

```ruby
module Shipments
  class Dispatch
    def self.call(shipment:) = new.call(shipment:)

    def call(shipment:)
      return if shipment.shipped?
      raise Errors::ValidationError, 'invalid_state' unless shipment.pending?
      return unless Locks.acquire_for_records([shipment], ttl: 2.minutes.to_i)

      dispatch(shipment:)
    end

    private

    # Runs only while holding the lock, so `ensure` never releases someone else's.
    def dispatch(shipment:)
      reserve_stock!(shipment)
      charge_payment!(shipment)
      shipment.transition_state!(new_state: Shipment::State::Shipped)
    rescue FailureError => e
      shipment.fail!(message: e.message)
    ensure
      Locks.release_for_records([shipment])
    end
  end
end
```

## Edges

- Controller: parse, call the service, render through `ModelSerializer`. Never `as_json` or hand-built hashes.
- Worker: load, guard, call one service. `sidekiq_options` on top, with a why-comment for non-obvious choices.
- Query conditions live in model scopes.

## Idioms

- `case` or a hash selects a value; assign once.
- Predicates end in `?` and guard edge cases first.
- `next if` at the top of a loop body.
- Shorthand at call sites: `call(user:)`.
- No `method_missing`, `const_get` registries, or `send` with built strings.
- Fix `Metrics/*` cops by splitting. Other `rubocop:disable`s need a reason.
- Sorbet `sig` on public methods, `T.let` on constants, no `T.untyped`.

## Tests

`describe '#instance_method'` and `'.class_method'`, factories, `travel_to` for time, one behaviour per `it`, no shared state.

## Migrations

Ship code that tolerates both shapes before the migration that changes them.

- Required column: add nullable, backfill, verify production and in-flight rows, then constrain.
- Removing a required column: make it nullable first.
- Changing data shape: double-write, backfill, move reads, drop the old.
