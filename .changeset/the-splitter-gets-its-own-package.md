---
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-split': patch
'@conciv/plugin-viewport': patch
'@conciv/app': patch
---

The plugin splitter is a package of its own, `@conciv/plugin-split`: it parses a plugin's source, analyses what its
`hooks` declaration registers, lifts the functions it injects into the host page, eliminates them from the half that
stays behind, and emits the file the page loads, the file the bundler runs and the plugin's own browser bundle. A
plugin builds with `experimental()` and `pageHooks()` from `@conciv/plugin-split/vite`, where
`@conciv/frontend-plugin-api/vite` used to hold them, and the list of modules the app provides to a plugin comes from
the same place. Nothing a plugin imports at runtime moved.
