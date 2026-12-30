---
'@conciv/app': patch
'@conciv/backend': patch
'@conciv/backend-app-api': patch
'@conciv/backend-plugin-api': patch
'@conciv/frontend-plugin-api': patch
'@conciv/unplugin': patch
---

Register early or late bundler hooks from a plugin's engine part with `editor.add(hooks, {enforce: 'pre'})` or `{enforce: 'post'}`. The browser plugin no longer has a registration phase before setup.

On Vite, conciv records React renderers before React Refresh runs and the page plugin imports bippy before the app executes.
