---
'@conciv/plugin-tanstack': patch
---

The app's own floating TanStack devtools buttons (`TanStackRouterDevtools`, `ReactQueryDevtools`, the unified `TanStackDevtools`) render through a conciv wrapper served by the plugin's bundler hooks. The first time conciv's widget is open, each button's logo flies into its conciv tab and the button leaves the page, with a toast to bring it back; a TanStack settings page has one switch per button. The engine keeps the choices per project, and a hidden button is never rendered, so nothing flashes on reload. The Router and Query tabs now mount TanStack's panels from the app's own import of the devtools package, so they work on webpack and Rspack as well as Vite, and the `devtools` rpc is gone.
