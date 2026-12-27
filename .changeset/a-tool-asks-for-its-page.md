---
'@conciv/errors': patch
'@conciv/protocol': patch
'@conciv/backend-app-api': patch
'@conciv/backend-plugin-api': patch
'@conciv/backend-defaults': patch
'@conciv/backend': patch
---

A tool asks for the browser page it acts in, and nothing is refused in advance for want of one. `Tool.Options.inTab` is gone, with the `tabId` the platform injected into the input, the strip that took it back off, `Tool.TabContext`, `Tab.latest()` and `tool.IN_TAB_INPUT_NOT_OBJECT`. A tool that acts on a page declares an optional `tabId` in its own input and resolves it with `context.tab.get(input.tabId)`, which answers the page that id names, else the page the call came from, marks the page as acted on, and never falls back to the page the user last looked at.

`context.tab.get` is also where a missing page is reported, with the facts a caller needs: `ai.NO_PAGE_OPEN` names the dev server's root and the address to open the app at (or says no bundler is attached, so it can name none) and states that a tool needing no page already runs in this call; `ai.TAB_NOT_NAMED` lists the pages open on this dev server; `ai.TAB_NOT_AUTHORIZED` carries the authorize line for a page whose widget has not paired; a named page that is not open still fails `tab.UNKNOWN`. `ai.NO_TAB` is gone, and `NO_PAGE_OPEN_GUIDANCE` is exported from `@conciv/errors` so the engine's refusal and the tab listing cannot drift.

A run that names neither tab nor session now reaches every tool that works off the dev server, instead of every capability being swept into a refusal, and it is consented like a named run: an act waits for the permission card. `list_tabs` answers `server` beside `tabs`, so an agent learns the root and the address even when no page is open. A plugin reads those addresses itself with `ctx.bundler.urls()`.
