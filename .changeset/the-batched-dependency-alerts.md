---
'@conciv/backend-defaults': patch
'@conciv/cli': patch
'@conciv/harness': patch
---

The bundled dependencies move above their advisory floors: `@hono/node-server` 2.2.0,
`es-toolkit` 1.54.0 and `cross-spawn` 7.1.2, the last closing a command-injection
advisory. No API changes.
