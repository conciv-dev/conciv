---
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-viewport': patch
---

A plugin bundle no longer references `process`. The `experimental()` build now defines `process.env.NODE_ENV` as `"production"`, the define the widget build already carries, so a library that reads it (`@tanstack/pacer` through `@tanstack/devtools-event-client`) is replaced at build time instead of throwing `process is not defined` in the page on a bundler that does not define `process`, such as Next.js with Turbopack.
