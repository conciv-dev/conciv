---
'@conciv/backend-plugin-api': patch
---

`experimental()` writes its artefacts itself, beside the `outFile`, instead of handing them to the host build's output.
A plugin added to an app's own bundler config now puts its bundle, manifest, types and halves where the engine resolves
them, rather than into the app's `dist/` where the engine never looks, and the app's own output is byte for byte what
it was without the plugin. With that, the Vite carrier is gone: the plugin no longer supplies an entry to a config
that names none, and no longer rewrites `build.outDir` and `build.lib` for a host config that names neither
`build.lib` nor `build.rollupOptions.input` — which was every framework app, so adding `experimental()` to one broke
that app's build. An app with a plugin folder adds `experimental({entry, outFile})` to the config it already has, and
needs no second Vite config and no second build.
