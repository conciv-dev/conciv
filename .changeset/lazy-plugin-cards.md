---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-page': patch
---

Plugin parts can load lazily: any renderer a plugin registers (a panel tab, a slot, a pill's menu, a settings page, a code block, a tool card) can draw a component made with Solid's `lazy(() => import(...))`. The widget wraps every plugin render in Suspense with its own loader, and a part that fails to load shows as a failed plugin. The page plugin's tool cards, session card and failed-call card and the terminal panel now load the first time they show, so less JavaScript loads with the page.
