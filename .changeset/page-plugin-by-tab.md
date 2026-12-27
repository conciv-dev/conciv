---
'@conciv/frontend-plugin-api': minor
'@conciv/protocol': patch
'@conciv/app': patch
'@conciv/backend': patch
---

The page plugin works by browser tab. A page call is matched by its tab id alone and the tab is checked open with `ctx.browserTabs.byId`, whatever session it shows; the page rpc's `sessionId` is optional and the widget no longer sends it. The frontend plugin context gains `ctx.browserTab: {id}`, and the page answers commands as that tab on the engine it is registered on, whether or not a chat is attached.
