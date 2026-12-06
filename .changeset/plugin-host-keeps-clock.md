---
'@conciv/backend-app-api': patch
---

A plugin's engine part keeps the engine's clock in everything it starts on activation, so its background work and its rpc handlers read the same time.
