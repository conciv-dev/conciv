---
'@conciv/unplugin': patch
---

A Vite dev server that restarts in process (a `vite.config.ts` change, the `r` shortcut, `server.restart()`) keeps one
conciv engine on the same port, so the page stays logged in. The engine now starts in the plugin's `buildStart`, after
Vite has closed the old server and its engine, instead of in `configureServer`, which ran while the old engine still
held the port. A failed engine start reaches Vite as a `buildStart` error (`unplugin.ENGINE_START_FAILED`), and a
failed stop is logged as `unplugin.ENGINE_STOP_FAILED`, never thrown into Vite.
