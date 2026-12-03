---
'@conciv/app': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
---

`ConcivInit.engine` takes an `EngineRef`, an opaque value only conciv's own code makes: the widget talks to the engine connection it carries instead of opening a socket of its own. `ConcivWidget` in `@conciv/react`, `@conciv/preact` and `@conciv/solid` passes it through.
