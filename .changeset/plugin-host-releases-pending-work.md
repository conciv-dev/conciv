---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
---

Disabling or reloading a plugin cancels its pending queries before removing cached results. Closing a toast or
letting it expire now releases its cleanup while the plugin stays active.

Pass a cancellation signal and an optional position together when opening a file, for example
`ctx.desktop?.launch(path, {signal: ctx.signal, position: {line: 12}})`. The widget also cancels the request
when the plugin stops.
