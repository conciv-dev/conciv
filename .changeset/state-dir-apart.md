---
'@conciv/types': patch
'@conciv/backend-defaults': patch
'@conciv/cli': patch
'@conciv/harness': patch
'@conciv/unplugin': patch
---

`@conciv/types/state-types` holds only `CONCIV_STATE_DIR`, with no Node import, so a browser bundle can name the state dir. The Node helpers that create it, `concivStateDir` and `createConcivStateDir`, move to `@conciv/types/state-dir`.
