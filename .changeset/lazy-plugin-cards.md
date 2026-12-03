---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
---

Plugin parts can load lazily: any renderer a plugin registers (a panel tab, a slot, a pill's menu, a settings page, a code block, a tool card) can draw a component made with Solid's `lazy(() => import(...))`. The widget wraps every plugin render in Suspense with its own loader, and a part that fails to load shows as a failed plugin. The terminal panel now loads the first time it shows, one lazy per mounted panel, so less JavaScript loads with the page.
