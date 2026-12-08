---
'@conciv/app': patch
'@conciv/errors': patch
'@conciv/backend': patch
'@conciv/serve': patch
'@conciv/unplugin': patch
'@conciv/client': patch
'@conciv/try': patch
---

Every conciv log goes through evlog and evlog's settings. Each engine line, a plugin's `Effect.log` included, is an evlog event, kept or dropped by evlog's level and masked by evlog's redaction before it reaches any output; the outputs are evlog drains: the log store, the terminal and OTLP. Debug and info lines now reach the dev server's terminal at those levels, as one JSON line per event on stderr. The dev server's own lines keep the `conciv-unplugin` service after the engine starts and are stored with the engine's. The widget has one logger for the page: every event it keeps shows in the browser console, also while the engine cannot take it, and is sent to the engine when it can. The login code is printed at every log level and is never stored. Effect logs in the browser follow the widget's level and redaction. An error in a stored row is the serialized error (name, message, stack and cause) as JSON.
