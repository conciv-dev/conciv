---
'@conciv/backend-plugin-api': patch
'@conciv/types': patch
'@conciv/unplugin': patch
---

A plugin that is a folder inside an app can declare `hooks`, and a declaration that reaches no page can no longer
fail in silence. Four things stood between the two. `experimental()` only ever saw a definition its host build
handed to `transform`, and an in-app plugin's engine part is in nobody's graph, so it now also reads the definition
from the directory of its `entry`, the way it already read a built-in's; the engine part is never bundled for an
in-app plugin, so nothing is lifted out of it, and the declaration stays inert in the source the engine loads, which
is what `defineBundlerHook` promises. The promise API gained `hooks` and `enforce`, and the package root now exports
`defineBundlerHook`: an author writing `Plugin.define({id, async setup})` could not declare a bundler hook at all.
The page-side lookup took the plugins named in the config, while the engine discovers a folder under
`conciv/plugin(s)` by itself; both now read one declaration of that layout, `sourcePluginDirs`, so an in-app plugin's
halves reach the page with no entry in the config naming it, and the lookup takes a half written beside a definition
as well as one under `dist/`. On top of that, a definition whose injected function the build cannot lift fails the
build naming the file and the half, and a plugin folder that declares hooks with no half built for it fails the
host's build naming the folder and what to add to the config. An in-app plugin's artifacts are written beside its definition, where
the engine resolves them and where the author can see them.
