---
'@conciv/plugin-tanstack': patch
---

The app's own floating TanStack devtools buttons (`TanStackRouterDevtools`, `ReactQueryDevtools`, the unified `TanStackDevtools`) render through a conciv wrapper served by the plugin's bundler hooks. The first time conciv's widget is open, each button's logo flies into its conciv tab and the button leaves the page, with a toast to bring it back; a TanStack settings page has one switch per button. The engine keeps the choices per project, and a hidden button is never rendered, so nothing flashes on reload.
