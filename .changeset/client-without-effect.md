---
'@conciv/client': patch
---

The engine connection, the plugin rpc and the settings run without Effect: the connection is a plain WebSocket under oRPC's own client, with the same reconnects, trust checks and timings. `makeBrowserEngineConnection`, `makeRpc` and `createClientSettings` take an optional evlog `Log`; without one they print to the console as before.
