---
'@conciv/frontend-plugin-api': patch
'@conciv/backend-plugin-api': patch
'@conciv/backend-app-api': patch
'@conciv/errors': patch
'@conciv/skills': patch
---

A local plugin's browser part is compiled by the engine: `plugin-experimental.tsx` in a plugin folder needs no Vite config and no build step. `buildExperimental(entry, read)` in `@conciv/frontend-plugin-api/vite` builds it in memory with the same plugins `experimental()` uses and reports every file it reads, so a failed build is still rebuilt when any of them changes. A local plugin folder with `package.json` exports may export its `./plugin-experimental` as source; an installed package still exports the built `.cjs` or `.js`.
