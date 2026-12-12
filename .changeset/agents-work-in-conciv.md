---
'@conciv/harness': patch
'@conciv/cli': patch
'@conciv/errors': patch
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
'@conciv/backend': patch
'@conciv/app': patch
---

Agents are taught to work in the user's page through conciv. The `AGENTS.md` section and the conciv skill that
`conciv init` writes teach the flow (the user's open tab first, else the sign-in link `list_tabs` gives, opened in any
browser tool; then the app's own login, typing, clicks and checks through conciv), one MCP call or CLI command per
common job, and `page_eval` as the last resort; they no longer advise eval for computed styles, hit-tests or stores on
`window`. Every sign-in step (`list_tabs` with no page, an unauthorized row's `authorize`, the hub's no-dev-server and
tab-not-open errors) says to keep working through conciv after sign-in and names the next calls. `list_tabs` rows carry
`instructions` only when the project set its own `systemPrompt`, never conciv's built-in chat agent prompt. Page errors
name the tab listing each agent has (`browser_tabs.list` in the widget, `list_tabs` or `conciv tools tabs` outside it)
and the capability names agents call (`page_wait`, `page_snapshot`), and the page namespace says where to start
(`page_snapshot`, then act). The widget's own UI tools are named `widget_snapshot`, `widget_act`, `widget_query` and
`widget_history` (namespace `widget`, permission action `widget.act`) instead of `agent_*`, so an outside agent no longer
takes them for its own tools. `page_console` entries carry `source`, the app's own call site, source-mapped when the dev
server serves a map, instead of conciv's console wrapper.
