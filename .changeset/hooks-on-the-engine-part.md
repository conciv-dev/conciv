---
'@conciv/backend-plugin-api': patch
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-split': patch
'@conciv/plugin-viewport': patch
'@conciv/app': patch
---

A plugin declares its bundler hooks on its engine part, beside the id they are keyed by:

```ts
export default Plugin.define({
  id: 'viewport',
  enforce: 'pre',
  hooks: defineBundlerHook((ctx) => ctx.inject(() => void install())),
  effect: (ctx) => …,
})
```

`defineBundlerHook` and its context types come from `@conciv/backend-plugin-api/effect` and are gone from
`@conciv/frontend-plugin-api`, where everything they describe was Node already: `ctx.transform`, `ctx.resolveId` and
`ctx.load` run inside the bundler, and the build had to open the engine source anyway to read the id. The build lifts
the function handed to `ctx.inject` out of that file and deletes it there, along with every module-level binding and
import only it reached, so the engine bundle carries none of the browser code the declaration touched.

The widget no longer carries a plugin's hooks at all, and the app no longer runs them a second time: `injectOnPage` is
gone, a widget bundle's definition has no `hooks`, and registering a plugin only reports what the page already
recorded. A plugin's hooks run where its author's bundler puts them or not at all, so an app the build does not inject
into - a Next app with no `instrumentation-client`, a bundler conciv has no plugin for - runs no hooks for any plugin.
