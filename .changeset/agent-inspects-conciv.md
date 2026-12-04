---
'@conciv/frontend-plugin-api': patch
'@conciv/backend-plugin-api': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/app': patch
'@conciv/errors': patch
---

Settings › Advanced has "Let the agent inspect conciv", off by default, per project or for all projects, and cleared by Reset all. Plugins read it as `ctx.app.inspectable()` in both parts. While it is on, the panel says so, and the page tools read conciv's own UI and requests (snapshot, screenshot, captures, the network log) but never act on it: a click, type or any other action on an element inside conciv is refused with `page.CONCIV_UI_READ_ONLY`, so the agent can see a permission card and never answer it.
