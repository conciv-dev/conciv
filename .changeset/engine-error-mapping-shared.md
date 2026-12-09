---
'@conciv/protocol': patch
'@conciv/serve': patch
'@conciv/backend-defaults': patch
---

The engine's error mapping and its oRPC handler options are shared, so a test engine answers calls the way the engine does.

- `@conciv/protocol/engine-errors` exports `wrapEngineEffect`, the `effect/wrap` every engine procedure runs in: a session `NOT_FOUND` becomes the engine `NOT_FOUND`, a tab error becomes `UNAVAILABLE`, and an engine catalog error is answered with its declared code and its `why` and `fix`, or `INTERNAL_SERVER_ERROR` when the procedure does not declare it. `wrapEngineEffect(record)` takes from its caller the effect that records each answered catalog error (the engine sets it on the call's evlog logger and logs an undeclared one), and returns the wrap. It moved out of `@conciv/backend-defaults`.
- `@conciv/serve/rpc-handler-options` exports `rpcHandlerOptions` (the error status map, the routing interceptor, the socket-trust refusal and the stream guard) and `RPC_PREFIX`, with no Node import. `@conciv/serve/rpc` builds its HTTP and WebSocket handlers from it and adds the evlog plugin, and no longer exports `RPC_PREFIX`.
