# @internal/frontend-utils

Shared Solid helpers for the design system and the frontend plugin API. The package builds declarations with tsdown. Both consumers bundle its source so published code needs no private package at runtime.

## createSimpleContext

`init` runs once per provider with its props. Use Solid hooks and register cleanup there. By default, a value with a `ready` accessor renders children only while ready. Set `gate: false` to render immediately.

Use `use()` when the provider is required. It throws outside the provider. For an optional read, use `useContext(context)?.value`. The box preserves falsy values such as `false`.

Plugin authors import `createSimpleContext` from `@conciv/frontend-plugin-api`.
