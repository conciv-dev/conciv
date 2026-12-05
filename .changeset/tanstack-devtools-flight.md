---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
---

`ctx.layout.state` says "closed" while the widget is closed and "open" for a listed tab that is not active, and a pane panel is not visible while the widget is closed. While the widget's open animation runs, a tab that will be "open" or "visible" reads "opening"; while its close animation runs, a tab that was "open" or "visible" reads "closing". With reduced motion there is no animation, so a tab goes straight to its new state.
