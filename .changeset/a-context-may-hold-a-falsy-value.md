---
'@conciv/frontend-plugin-api': patch
---

A context built with `createSimpleContext` can hold a value that is legitimately falsy. The `use` hook decided
whether a provider was above it by testing the value's truthiness, so a `createSimpleContext<boolean>` whose
provider supplied `false` threw `use<Name> called outside <Name>` from inside its own provider, sending a plugin
author to look for a provider that was already there. The provider now hands the context a box that holds the
value, and the hook throws only where no provider put a box above it, so `false`, `0`, `''` and `NaN` reach the
hook as themselves. The error, its message and its arguments are unchanged.

For the same reason a gated provider no longer reads `ready` off a value that cannot have one: a context whose
value is `null` or `undefined` used to fail while rendering the provider, before the hook was ever called.
