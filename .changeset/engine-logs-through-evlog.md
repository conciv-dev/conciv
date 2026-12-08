---
'@conciv/app': patch
'@conciv/errors': patch
'@conciv/backend': patch
'@conciv/serve': patch
'@conciv/unplugin': patch
'@conciv/client': patch
'@conciv/try': patch
---

Every conciv log goes through evlog and evlog's settings. Each engine line, a plugin's `Effect.log` included, is an evlog event, kept or dropped at the engine's own level and masked by the engine's own redaction before it reaches any output, so two engines in one process no longer change each other's logs; the terminal is evlog's own output, and the log store and OTLP are evlog drains. Debug and info lines now reach the dev server's terminal at those levels. The dev server's own lines keep the `conciv-unplugin` service after the engine starts and are stored with the engine's. The widget has one logger for the page: it prints to the browser console only at the page's level (before sign-in, after the widget goes, and when following the settings ends), and while it follows the engine's settings it is silent and sends its events to the engine. `conciv try` prints the engine's events as JSON on stderr at the effective level and redaction, and an engine log line inside a span keeps its trace link over OTLP. The login code is printed at every log level and is never stored. Effect logs in the browser follow the widget's level and redaction.
