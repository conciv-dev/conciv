# Plugins

Rules for work under `packages/plugins/`. Repo-wide rules are in the root `AGENTS.md`.

## Plugin landmines

- Before a plugin builds plumbing, look for the primitive in the plugin APIs (`frontend-plugin-api/src/host-apis.ts`,
  `backend-plugin-api/src/effect/plugin.ts`); what is there is used, not rebuilt.
- Effect belongs to the engine part. A browser part is Solid and the plugin API: no `Effect`, no
  `ManagedRuntime`, no `SubscriptionRef`, `Semaphore` or `FiberHandle` in the window. Hold state in Solid, await a
  promise, and put async work where `Plugin.Setup` says it goes — `createKeyed`, or `useQuery` from `@conciv/client`
  in a view, with `ctx.signal`.
- A plugin's saved state (a user's choice, anything that outlives the page) goes through the browser part's
  `ctx.storage.store(key, {schema, initial, scope})`, or `stores` in the definition for keys known up front. A
  `'server'` scope is kept by the engine in its settings, per project, for every browser. Never build it yourself: no
  engine `ctx.storage` plus rpc procedures, change events, revisions or write locks to carry a browser choice.

- `ctx.ui` is a subset of `@conciv/ui-kit-system`, not the whole of it. Before building any control, list
  `packages/ui-kit-system/src/` — `SegmentGroup`, `NumberInput`, `RadioCards`, `Tabs` and more live there and are
  invisible from `ctx.ui`. A part the kit already has is never rebuilt: if `ctx.ui` lacks it, that is a gap to raise
  with the maintainer, and the wrapper belongs beside `Switch` in `frontend-app-api/src/plugin/ui.tsx`. The same goes
  for artwork: the app's icon catalog (`ui-kit-chat/src/icons/catalog.ts`) is where an icon is added, not a plugin's
  own SVG.
- Nothing is added to the ui-kit packages (`ui-kit-*`) or to the internal plugin ui (`OpaqueUi.toInternal`,
  `@internal/frontend-app-api`) without the maintainer's specific request. A plugin that misses a part builds it in
  its own package.
- Import CSS with `?inline` and contribute it through `ctx.add(Style, css)`.
- Whiteboard (TanStack DB collections): never write to the db inside a collection subscription,
  effect, or render body: it triggers a re-render storm. Writes go in event handlers only.
- The widget bundle must externalize the shared Ark/Solid deps; a second bundled copy splits the
  Solid/Ark context and plugin popovers render at 0,0. Guarded by the mount-externals build test (`packages/app/test/unit/mount-impl.unit.test.ts`);
  don't weaken it.
- Code that must run before the host page's own code goes in a `./runtime-entry` export, not in `setup` and not in
  `beforeRegister`. The host imports that export into the app's own modules, so it is evaluated before them on every
  bundler; `beforeRegister` runs early enough only for a plugin built into the widget, because an external plugin's
  bundle is fetched after the widget mounts. The export must be node-resolvable: on Turbopack an app module can import
  a package specifier and nothing else — not an absolute path, not a `virtual:` id, and `turbopack.resolveAlias` maps a
  specifier to another specifier rather than to a file. Keep that entry small and side-effect-guarded; the viewport
  plugin's is three lines (`packages/plugins/viewport/src/runtime-entry.ts`).
