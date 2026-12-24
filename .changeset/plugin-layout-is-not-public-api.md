---
'@conciv/types': minor
'@conciv/backend-plugin-api': patch
'@conciv/unplugin': patch
---

`@conciv/types/plugin-layout` is gone. It held seven build filenames, and `@conciv/types` is published, so
`engineArtefacts`, `bundlerArtefacts`, `EngineArtefact`, `BundlerArtefact`, `publishedEnginePath`,
`publishedBundlerPath`, `publishedOutDir`, `sourcePluginDirs` and `widgetPackage` were public API a third
party could see and we could not change freely, for internals. It was ceremony too:
`publishedEnginePath('server')` returned `'dist/index.js'` through a key, a type derived from the key and a
resolver, and the caller already knew which file it wanted. Each package now writes down the filenames it
uses, in the module that uses them: the emitter in `@conciv/backend-plugin-api`, the reader in
`@conciv/unplugin`, and the plugin directory names in the engine that scans them. Two packages agreeing on
a filename by both writing it down is a convention, not an API.
