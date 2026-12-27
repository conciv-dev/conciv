---
'@conciv/types': minor
'@conciv/protocol': minor
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
---

`BrowserTabId` moves to `@conciv/types/chat-types` as a branded id, with `createBrowserTabId()` and the `x-conciv-browser-tab-id` header name `CONCIV_BROWSER_TAB_HEADER`. `@conciv/protocol/schema/browser-tab` and `@conciv/protocol/schema/rpc` no longer export it.
