---
'@conciv/types': patch
'@conciv/home': patch
'@conciv/backend-defaults': patch
'@conciv/cli': patch
'@conciv/harness': patch
'@conciv/unplugin': patch
---

`@conciv/types/state-types` holds only `CONCIV_STATE_DIR`, with no Node import, so a browser bundle can name the state dir. The Node helpers that create it, `concivStateDir` and `createConcivStateDir`, move to `@conciv/home/state-dir`, and `engine-trust` and `migration-lock` move from `@conciv/types` to `@conciv/home` too: `@conciv/types` holds wire types only.
