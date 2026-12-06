---
'@conciv/frontend-plugin-api': patch
'@conciv/errors': patch
'@conciv/app': patch
'@conciv/plugin-tanstack': patch
---

A plugin keeps a store on the engine with `scope: 'server'` and never looks up which server it runs on; the tanstack plugin opens its saved devtools buttons once, that way.
