---
'@conciv/errors': patch
'@conciv/protocol': patch
'@conciv/backend-app-api': patch
'@conciv/backend-plugin-api': patch
'@conciv/backend-defaults': patch
'@conciv/backend': patch
'@conciv/app': patch
'@conciv/plugin-tanstack': patch
'@conciv/plugin-design': patch
---

The platform owns browser tabs. A tool that acts in a tab declares `options.inTab: true`: the engine adds an optional `tabId` to the input the agent sees, picks the tab (the one named, else the first `browser_tabs.list` lists), fails the call with `tab.NONE_OPEN` or `tab.UNKNOWN` from `@conciv/errors`, and calls `execute` with the input without `tabId` and the tab on `context.tab` (`Tool.TabContext`). The engine registers the one `browser_tabs.list` tool; `page.tabs.list` and `tanstack.tabs.list` are gone, and the page and TanStack plugins no longer pick a tab or describe the rule. `ctx.browserTabs.resolve(sessionId, tabId?)` gives the same tab to code that runs outside a tool call, and `page.operate` and `page.hmr.wait` take that resolved `tabId`. The `tool.WIDGET_MISSING` error is replaced by `tab.NONE_OPEN`.

A direct tool call over MCP that fails with a catalog error now reads its message without an `EvlogError:` prefix, and a tab refusal reads `CODE: message fix` (for example `tab.NONE_OPEN: No browser tab of this session is open. Ask the user ...`). A `tabId` that is not a browser tab id fails as invalid input naming `tabId`.
