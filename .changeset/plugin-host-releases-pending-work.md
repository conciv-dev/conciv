---
'@conciv/app': patch
'@conciv/client': patch
'@conciv/frontend-plugin-api': patch
---

Disabling or reloading a plugin cancels its pending queries before removing cached results. Closing a toast or
letting it expire now releases its cleanup while the plugin stays active.

The widget cancels pending `ctx.desktop?.launch(path, {line: 12})` requests when the plugin stops.
