---
'@conciv/backend': patch
'@conciv/protocol': patch
'@conciv/plugin-design': patch
'@conciv/plugin-insights': patch
'@conciv/plugin-ios': patch
'@conciv/plugin-recorder': patch
'@conciv/plugin-tanstack': patch
'@conciv/plugin-test-runner': patch
'@conciv/plugin-whiteboard': patch
---

tsdown now writes every tsdown-built package's `exports` from its entries, and each package exports `./package.json`. Three duplicate subpaths are gone: a plugin's `./server` (the engine already falls back to `.`), `@conciv/backend/start` (import `@conciv/backend`) and `@conciv/protocol/schema/schema` (import `@conciv/protocol/schema`).
