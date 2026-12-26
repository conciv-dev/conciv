---
'@conciv/ui-kit-system': minor
'@conciv/app': patch
---

The tree part owns its machine. `TreeView` gains a `Root` and a `useTreeView` of its own, both built on the kit's `useMachine` over `@zag-js/tree-view`, so a tree registers with the agent layer the way every other kit part does: it answers `expand`, `collapse`, `select` and `deselect`, reports `expandedValue` and `selectedValue` as the state it holds, and takes its node values from the collection it was given. Virtualising callers keep `RootProvider` and lose nothing. The internal ui's `TreeView` takes a new optional `readText`, the name a reader sees, which is what typeahead matches on and what the agent calls each node; without it a row is still named by its key, as before.
