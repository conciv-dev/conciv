---
'@conciv/backend-plugin-api': patch
'@conciv/unplugin': patch
'@conciv/app': patch
---

The half the host page loads no longer has to be one self-contained file. The build emits what the injected functions
reach as `dist/runtime-entry-shared.js` beside the half and imports it from there, and the half delivered to a bundler
is keyed on its own file path with a `?conciv-hooks` query, so a relative import inside it resolves against the file's
own folder. webpack and rspack keep the bare file path they resolve natively. On Next, a built-in half whose path
leaves the app is still pasted into `instrumentation-client` and still carries everything it reaches, because pasted
text has no folder of its own to import from and only pasting wins the race against the app's framework; a half that
resolves inside the app is imported like any other. Every refusal keeps its wording: nothing but the sibling may be
imported, and Solid, Effect, zod, `@conciv/*` and `node:` modules are refused in both files.
