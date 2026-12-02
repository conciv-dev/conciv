---
'@conciv/unplugin': patch
---

On a Solid host, Vite now pre-bundles the widget's Solid dependencies (`@ark-ui/solid`, its `@zag-js/*` machines and `lucide-solid`) instead of serving them file by file. When the host's client conditions include `solid`, the vite plugin adds `unplugin-solid/rolldown` to the dependency optimizer and lets it take `.jsx` entries. `unplugin-solid` is an optional peer: without it the plugin logs one line and changes nothing.

A package that exports plain `.jsx` with no `solid` condition (SolidStart's `@solidjs/start`) is excluded from the optimizer, so it is served as before: its client imports the host's app through `solid-start:app`, which the dependency scan cannot follow, and pre-bundling it made Vite find `@solidjs/start/router` late and reload the page.
