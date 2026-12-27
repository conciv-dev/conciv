---
'@conciv/backend-defaults': patch
---

A chat turn keeps the browser tab it was sent from: `chat.send` reads the `x-conciv-browser-tab-id` header and every tool call of that turn carries it as `browserTabId`. The chat's `execute_typescript` no longer takes a `tab` argument: it acts in its turn's tab, and a page tool's own `tabId` names another page.
