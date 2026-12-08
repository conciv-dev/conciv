---
'@conciv/backend-app-api': patch
---

The plugin host's log settings, log units and per-plugin log context come from the browser-safe `@internal/log` entry, so the host layers also run in a browser. The engine logs exactly as before: only `LogSettings.layer` (redaction, the drains) stays Node-only, and a log unit on Node still runs in its AsyncLocalStorage.
