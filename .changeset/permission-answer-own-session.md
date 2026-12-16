---
'@conciv/app': patch
'@conciv/client': minor
---

A permission answer carries its own session. The chat session sends `chat.permissionDecision` with its own session id in the call's context, so an ask answered in a quick pane that is not the focused one is decided in the session that asked. The widget no longer keeps an "active session" or sends a session header on every call; the route says which chats a page shows. `SessionAccessor` is removed from `@conciv/client`, and `makeEngineRpcClient(connection, context?)` takes one static `RpcClientContext` (`concivSessionId`, `concivBrowserTab`) in place of its `session` and `tab` accessors; a context a call gives itself wins over it.
