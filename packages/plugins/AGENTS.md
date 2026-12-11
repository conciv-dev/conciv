# Plugins

Rules for work under `packages/plugins/`. Repo-wide rules are in the root `AGENTS.md`.

## Plugin landmines

- Before a plugin builds plumbing, look for the primitive in the plugin APIs (`frontend-plugin-api/src/host-apis.ts`,
  `backend-plugin-api/src/effect/plugin.ts`); what is there is used, not rebuilt.
- A plugin's saved state (a user's choice, anything that outlives the page) goes through the browser part's
  `ctx.storage.store(key, {schema, initial, scope})`, or `stores` in the definition for keys known up front. A
  `'server'` scope is kept by the engine in its settings, per project, for every browser. Never build it yourself: no
  engine `ctx.storage` plus rpc procedures, change events, revisions or write locks to carry a browser choice.

- Nothing is added to the ui-kit packages (`ui-kit-*`) or to the internal plugin ui (`OpaqueUi.toInternal`,
  `@internal/frontend-app-api`) without the maintainer's specific request. A plugin that misses a part builds it in
  its own package.
- Import CSS with `?inline` and contribute it through `ctx.add(Style, css)`.
- A plugin restyles a kit part by passing its own class, for example `class="justify-start"` on `ui.Button`. It wins
  because the widget adopts each plugin sheet after its own (`frontend-app-api/src/plugin/render.tsx`). Never use `!`.
- Whiteboard (TanStack DB collections): never write to the db inside a collection subscription,
  effect, or render body: it triggers a re-render storm. Writes go in event handlers only.
- The widget bundle must externalize the shared Ark/Solid deps; a second bundled copy splits the
  Solid/Ark context and plugin popovers render at 0,0. Guarded by the mount-externals build test (`packages/app/test/unit/mount-impl.unit.test.ts`);
  don't weaken it.
