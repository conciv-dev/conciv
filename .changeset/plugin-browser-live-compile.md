---
'@conciv/frontend-plugin-api': patch
'@conciv/backend-plugin-api': patch
'@conciv/backend-app-api': patch
'@conciv/errors': patch
'@conciv/skills': patch
---

A local plugin's browser part is compiled by the engine: `plugin-experimental.tsx` in a plugin folder needs no Vite config and no build step. `buildExperimental(entry)` in `@conciv/frontend-plugin-api/vite` builds it in memory with the same plugins `experimental()` uses.
