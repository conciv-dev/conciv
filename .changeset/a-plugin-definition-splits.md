---
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-viewport': patch
'@conciv/app': patch
---

A plugin declares its bundler side as `hooks: defineBundlerHook(...)`, and the build splits that definition. The
declaration's `transform`, `resolveId` and `load` run in Node, inside the bundler; the function it hands to
`ctx.inject` runs in the host page's own module graph, before the app's code. `experimental()` now emits a thin entry
holding the declarations and a `__splitSetup` export, with the setup lifted into its own chunk the app fetches on
demand, so the declarations load without the setup's code; the author still writes one file and declares nothing for
it. The app awaits `__splitSetup` while it loads the bundle and hands `create` a plain synchronous setup. A plugin
whose hooks already ran in the host page's own graph records that on the page, and the app runs the declaration's
injected functions only when they did not, reporting the error that call caught, which no log could carry before the
app existed. The half the page loads is emitted too, from the same source and in a build of its own: the declarations
and only what the injected functions reach, bundled into one framework-free file the host page's own bundler serves,
which calls them guarded and records the call on the page; a `node:` module reaching that half fails the build rather
than disappearing from it, as does a bundler hook declared under another property. The declaration's own half is
emitted beside it for the bundler to run. A throw there now costs the page one feature rather than its whole client
graph, the viewport plugin no longer hand-writes that half, and the engine no longer serves a stale copy of it for its
lifetime. `beforeRegister` is gone.
