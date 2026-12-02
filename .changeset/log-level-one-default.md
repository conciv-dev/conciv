---
'@conciv/types': patch
'@conciv/app': patch
'@conciv/unplugin': patch
'@conciv/cli': patch
'@conciv/backend-defaults': patch
---

Every conciv logger defaults to `error`: the engine, the widget, the CLI's own diagnostics, the dev server's host log, the Next.js widget and the page-side mount logger. `readLogLevel` in `@conciv/types/config-types` holds the one fallback; `createConciv`, `mountConciv`, `startConcivWidget` and the Vite hook take their level from it instead of their own `off`.
