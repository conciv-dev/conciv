---
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
---

The record a plugin's hooks write on the page, and the read the app does of it, are one module now
(`@conciv/frontend-plugin-api/page-hooks`): `recordPageHooks(id, run)` for a half that is compiled from TypeScript,
`drainPageHooks(id)` for the app, and the name of the global for the half the compiler emits as text. The page
plugin's own half is three lines over that module instead of a hand-copied guard.
