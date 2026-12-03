---
'@conciv/protocol': patch
'@conciv/app': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
---

`ConcivInit.engine` takes an `Engine` (`@conciv/protocol/widget`, re-exported from `@conciv/app`), an opaque value only conciv's own code makes: the widget talks to the engine connection it carries instead of opening a socket of its own. `ConcivWidget` in `@conciv/react`, `@conciv/preact` and `@conciv/solid` passes it through. The handle's command refs are renamed: `Panel` is now `PanelDefinition` and `Engine` is now `EngineDefinition` (`conciv.rpc(PanelDefinition).open()`), with no alias.
