---
'@conciv/app': patch
'@conciv/backend': patch
'@conciv/backend-app-api': patch
'@conciv/backend-plugin-api': patch
'@conciv/frontend-plugin-api': patch
'@conciv/unplugin': patch
---

Register early or late bundler hooks from a plugin's engine part with `editor.add(hooks, {enforce: 'pre'})` or `{enforce: 'post'}`. The browser plugin no longer has a registration phase before setup.

A plugin that needs code in the page before the app's own answers the published `PREAMBLE` id from its `load` hook, and the dev server serves it as one module script per plugin, ordered the same way. The page plugin uses it to keep the renderers React Refresh's hook would otherwise drop, so its prop, hook and context overrides work again.
