---
'@conciv/plugin-tanstack': patch
'@conciv/plugin-viewport': patch
'@conciv/protocol': patch
'@conciv/backend': patch
---

A tool that drives a browser page now asks for the page it acts in: the `page`, `tanstack` and `viewport` tools take an optional `tabId` in their own input and resolve it through `tool.tab.get`, instead of the platform injecting the field and picking a tab behind the tool. `tabId` is one shared schema piece, `TabIdInput` in `@conciv/protocol/schema/browser-tab`. A call that comes from a page still needs no `tabId`; a call from anywhere else names the tab it means, and is refused by name when it does not.
