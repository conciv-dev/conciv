---
'@conciv/plugin-tanstack': patch
'@conciv/app': patch
---

TanStack's own floating devtools buttons (Router, Query, or the unified TanStack Devtools) fly into conciv's Router and Query tabs the first time the widget is open on a project, then hide, with a toast whose action brings the button back. With reduced motion they hide at once. `ctx.layout.state` says "closed" while the widget is closed and "open" for a listed tab that is not active, and a pane panel is not visible while the widget is closed.
