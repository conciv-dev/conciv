---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-page': patch
---

Plugin parts can load lazily. Every renderer a plugin registers (a panel tab, a slot, a pill's menu, a settings page, a code block, a tool card, a note card) can draw a component made with Solid's `lazy()`, and takes an optional `pendingComponent` shown while that part loads. The widget wraps every plugin render in Suspense with the plugin's `pendingComponent` or its own small loader, and a part that fails to load shows as a failed plugin. The page plugin's tool, session and note cards, the terminal panel and the widget's heavier plugin UI (Markdown, tool cards, code blocks, JSON trees, the mention field) now load the first time they show, so less JavaScript loads with the page.
