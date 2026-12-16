---
'@conciv/client': minor
'@conciv/backend-defaults': patch
'@conciv/app': patch
---

Every rpc call carries its browser tab. `makeEngineRpcClient(connection, context?)` takes a static `RpcClientContext` (such as `{concivBrowserTab}`) and sends its `concivSessionId` and `concivBrowserTab` as the `x-conciv-session-id` and `x-conciv-browser-tab-id` headers, and the widget sends its own tab on every call. The engine reads the tab header (a malformed one is `BAD_REQUEST`) and passes it into a plugin tool's `Tool.Context.browserTabId` through `registry.invoke`.
