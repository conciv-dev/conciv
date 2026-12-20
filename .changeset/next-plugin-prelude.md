---
'@conciv/unplugin': minor
'@conciv/plugin-viewport': minor
'@conciv/types': patch
---

A plugin's early runtime now reaches the page on every bundler, and the host owns getting it there. `withConciv` and the unplugin instance both ask one question — which configured plugins export `./runtime-entry` — and prepend `import "<package>/runtime-entry"` to the app's own `.ts`, `.tsx` and `.jsx` modules: through a loader `@conciv/unplugin` ships for Turbopack, which runs no webpack plugins, and through the unplugin instance's own transform for Vite, webpack and rspack. Injection is scoped to modules under the project root and outside `node_modules`, because a package specifier only resolves from the app.

This fixes Next, where a plugin's bundler hooks were never called and a `MediaQueryList` read at module scope missed emulation: at an emulated 390×844 it reported `false` and never fired, while the same page on Vite reported `true` and fired once.

`@conciv/plugin-viewport` exports its runtime at `./runtime-entry` and no longer injects it itself: its `inject.ts`, its virtual module and the `resolveId`/`load`/`transform` it registered through `ctx.bundler` are gone, along with the read of its own `dist/runtime-entry.js` and the idle-runtime fallback it needed when that file was missing. `@conciv/types` loses the `./runtime-import` subpath it briefly carried; that logic belongs to the host, not to a package of types. `ctx.bundler` itself is unchanged and still serves the plugins that use it.
