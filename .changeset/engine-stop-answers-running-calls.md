---
'@conciv/backend-defaults': patch
'@conciv/serve': patch
---

When the engine stops it now ends the running work first — model listings, idle triggers, Code Mode programs, outside calls, pending permission asks and live runs — and only then closes the listener and the connections, so a call still running is answered on a connection that is still open. A call the stop ended answers with `ai.ENGINE_STOPPED` ("the conciv engine stopped; call again once it is back") instead of leaving its caller to wait out its own request timeout. The graceful close keeps its single `gracefulCloseMs` budget: it drops the idle keep-alive connections at once and spends the budget only on a reply still being written.
