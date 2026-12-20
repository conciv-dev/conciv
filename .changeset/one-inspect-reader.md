---
'@conciv/backend-app-api': patch
'@conciv/errors': patch
'@conciv/backend-defaults': patch
'@conciv/ui-kit-system': patch
'@conciv/client': patch
'@conciv/types': patch
'@conciv/app': patch
---

Settings are layers, and one reader answers any key. `@conciv/types` holds one table of what a user may set, each key declared with its schema and its fallback together, and the skins conciv ships; a stored record is decoded into a layer once where it loads, and `@conciv/client` orders the layers (`settingsLayers`) and answers a key from the last layer that defines it (`latest`), so a read costs no decode. The engine and the widget read "Let the agent inspect conciv" through that one reader, so a setting can no longer mean two things, and an `App` is built with its reader instead of falling back to "not inspectable". The engine's settings are a scoped service now: each file is decoded once where it loads, watched, and reloaded when something outside the engine edits it, so an edit on disk reaches the panel; a settings file that cannot be read fails with a named error instead of reading as empty.
