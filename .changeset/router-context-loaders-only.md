---
'@conciv/app': patch
---

The widget's router context holds only what route guards and loaders read (`rpc` is now the query utils, and `drafts` and the plugin panel holder are gone), and a plugin view checks its own panel key: a view whose key no plugin lists goes back to its session, also when that only turns out once the plugins finish loading.
