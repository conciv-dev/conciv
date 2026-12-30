---
'@conciv/frontend-plugin-api': patch
---

The page plugin now uses Solid owners for page commands, capture and the agent cursor. The browser plugin API removes `createScopedRuntime`. To migrate, register cleanup with Solid’s `onCleanup` and pass `ctx.signal` to asynchronous work.
