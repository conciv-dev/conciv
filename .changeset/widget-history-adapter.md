---
'@conciv/app': patch
'@conciv/protocol': patch
'@conciv/errors': patch
'@conciv/plugin-ios': patch
---

A named widget's history is one router history kept in the engine, instead of a memory history with a separate process that copied it there; it still reopens where the user left it after a reload. The widget handle no longer offers `rpc(EngineDefinition).rebind`: a widget keeps the engine it was mounted with, and to use another one you unmount it and mount a new one. The iOS bridge no longer asks the page to rebind: the Swift SDK already reloads the page from the engine's new address.
