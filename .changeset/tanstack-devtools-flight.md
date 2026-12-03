---
'@conciv/plugin-tanstack': patch
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
---

TanStack's own floating devtools buttons (Router, Query, or the unified TanStack Devtools) fly into conciv's Router and Query tabs the first time the widget is open on a project, then hide, with a toast whose action brings the button back. With reduced motion they hide at once. The engine keeps each button's choice for the project (the plugin's `devtoolsButtons` and `setDevtoolsButtons` rpc, with a `devtoolsButtons` event on every change), so every tab agrees and a cleared browser keeps it. `ctx.layout.state` says "closed" while the widget is closed and "open" for a listed tab that is not active, and a pane panel is not visible while the widget is closed. While the widget's open animation runs, a tab that will be "open" or "visible" reads "opening"; while its close animation runs, a tab that was "open" or "visible" reads "closing". With reduced motion there is no animation, so a tab goes straight to its new state. A logo flies only once its tab is "open" or "visible", so it lands on the settled tab, and a flight stops as soon as the widget starts closing.
