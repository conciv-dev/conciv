---
'@conciv/unplugin': patch
'@conciv/plugin-viewport': patch
---

The half of a plugin that has to run before the app's own modules now reaches every bundler through one path in the
host. `@conciv/unplugin` looks for the file the plugin's build emits, stages it under the app's own root so a bundler
that resolves nothing but a package specifier can reach it, and prepends its import from both ends it owns: the
unplugin instance's transform for Vite, webpack, rspack, rollup and esbuild, and a loader it ships for Turbopack,
which runs no bundler plugins at all and left Next with nothing of the kind. Injection is limited to the app's own script
modules, lands after a leading `'use client'` or `'use server'` directive, and happens once per module. A plugin whose
hooks cannot be read or staged is reported and skipped, and the app, the widget and every other plugin keep
working. The viewport plugin drops the virtual module and the bundler hooks it used to serve itself; the author
declares nothing for any of it.
