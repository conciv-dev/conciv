---
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-viewport': patch
'@conciv/app': patch
---

A plugin that declares `beforeRegister` has its definition split at build time. `experimental()` now emits a thin
entry holding the declarations and a `__splitSetup` export, with the setup lifted into its own chunk the app fetches
on demand, so the declarations load without the setup's code; the author still writes one file and declares nothing
for it. The app awaits `__splitSetup` while it loads the bundle and hands `create` a plain synchronous setup. A
plugin whose hooks already ran in the host page's own graph records that on the page, and the app skips its
`beforeRegister` instead of calling it a second time and reports the error that call caught, which no log could carry
before the app existed. The half the page loads is emitted too, from the same source and in a build of its own: the declarations
and only what `beforeRegister` reaches, bundled into one framework-free file the host page's own bundler serves, which
calls it guarded and records the call on the page. A throw there now costs the page one feature rather than its whole
client graph, the viewport plugin no longer hand-writes that half, and the engine no longer serves a stale copy of it
for its lifetime.
