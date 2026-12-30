---
'@conciv/frontend-plugin-api': patch
---

`createSimpleContext`'s implementation moves out of the package's `src/` root into `src/reactive/`, beside the entry that re-exports it. A package's `src/` root holds only its public entry files, one per `exports` entry, and this one is an internal reached through `reactive.ts`. Nothing about what it does or what it exports changes.
