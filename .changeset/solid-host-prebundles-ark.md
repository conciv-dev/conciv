---
'@conciv/unplugin': patch
---

On a Solid host, Vite now pre-bundles the widget's Solid dependencies (`@ark-ui/solid`, its `@zag-js/*` machines and `lucide-solid`) instead of serving them file by file. When the host's client conditions include `solid`, the vite plugin adds `unplugin-solid/rolldown` to the dependency optimizer and lets it take `.jsx` entries. `unplugin-solid` is an optional peer: without it the plugin logs one line and changes nothing.
