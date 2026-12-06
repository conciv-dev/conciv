# Widget handle `conciv.rpc(Panel)` on Effect, and the site runs its dev widget

Replaces `2026-12-02-widget-handle-rpc-and-site-dev-widget.md`, whose PR 1 (oRPC in the page) shipped as #1326 and is closed. That file is kept as the record of what not to do.

Rebuild plan for PR #1315 (`fix/site-dev-widget-rpc`, which replaced #1285). Do not reuse either branch. Its specs (`docs/specs/dev-widget-and-handle-rpc.md`, `docs/specs/widget-rpc.md`) were never pushed.

## What the work is for (from #1315 and #1285)

1. **Site dev:** `apps/site` runs conciv's dev widget (`conciv()` instead of `conciv({widget: false})`), and the try-it widget starts unbound (`apiBase: ''`), as in production, so the dev landing shows no "Authorize conciv".
2. **The handle reaches its own widget.** Today `createConciv()` returns `{mount, unmount, open, close, toggle, rebind}`:
   - `open`/`close`/`toggle` go through a page-wide window event bus (`@conciv/types/event-bus`, `createEventBusClient` with retries);
   - `rebind` dispatches a `conciv:rebind` window event.

   So two widgets on one page act on each other's commands, and a command sent before the app is listening is retried on a timer. The goal: a call goes to this handle's own widget, waits until it is interactive, and fails clearly when there is no widget.

3. Site: the Try button sets `?try=1`, and `mount-live-widget` opens the panel through the handle. `apps/site/src/lib/panel-commands.ts` goes.

## Why #1315 is slop

- **It hand-rolls an rpc layer beside the repo's rpc library.** It adds `WidgetApiRef<TApi>` refs with a `$$type`, a phantom `T?: TApi`, and a `methods` name list that repeats the type. `rpc()` builds the client with `Object.fromEntries(...) as TApi`, and `runCall` dispatches with `Reflect.get(apis, ref.id) as WidgetApiMethods<TApi>`: two casts. The types should come from one definition with no casts. (oRPC was the first answer here and was wrong: it is the engine's backend API, not an in-page call. See PR 1.)
- **The same API types are written twice:** `Panel`/`Engine` in `packages/app/src/mount.ts`, and `WidgetPanel`/`WidgetEngine` in `packages/frontend-defaults/src/app/widget-app.ts`.
- **Plumbing through four layers.** A `ref` callback goes through the router config, then the router context, then `RootChrome` (which calls `ref({open, close, toggle})`), then `handOver`, then an `OpaqueWidgetApp` versioned opaque type (built for plugin-facing extension points, not for one internal hand-off), then `Platform.ref`, then an Effect `Deferred`/`Scope`/`Fiber` in `mount-impl.tsx`, just to wait until the app is ready.
- **Three changes in one PR:** site dev wiring, a published API change (`ConcivHandle`, and `@conciv/plugin-ios`'s `builtins`), and the event-bus deletion.

## The plan

### PR 1: `conciv.rpc(Panel)` on Effect, with no oRPC (replaces #1326, rebuilt from main)

**Why not oRPC.** oRPC is the engine's HTTP API. This call never leaves the page, so the oRPC runtime (handlers, a `MessageChannel`, `RPCHandler`/`RPCLink`/`DynamicLink`, an abort-signal interceptor) added only hacks. #1326 shipped them, and its `.handler(` text in the widget chunk deadlocked TanStack Start in dev (its server-function scan matches `.handler(` in `node_modules` files). #1326 is closed with a link to this section.

**Rejected after checking the code:**

- In-process plugin contracts (`Contract.define` + `ctx.provide`/`ctx.use`): only a plugin can provide (`frontend-app-api/src/plugin/host.tsx:677`, `owns()` :873); the panel is the shell, not a plugin; and the handle cannot reach the host's contracts.
- Widening the `notifyInteractive` callback: it is copied field by field through four layers (`mount-impl.tsx:165`, `frontend-defaults.tsx:100`, `router.tsx:216`, `__root.tsx:203`), which is the plumbing #1315 was closed for.
- An Effect runtime with `Layer` services in the shell: the shell has none today (no `Layer`/`ManagedRuntime`/`Context` tag in `frontend-defaults/src` or `app/src`). It only pays off if the shell moves to Effect services in general.

**The design (maintainer, 2026-12-02: Effect for the mount, the small version for the hand-off):**

1. **Types.** One `Panel` and one `Engine` interface in `@conciv/protocol` (`open`/`close`/`toggle`: no input, `Promise<void>`; `rebind({apiBase})`). The refs `Panel`/`Engine` that `rpc` takes are exported from `@conciv/app`. `NOT_MOUNTED` and `UNMOUNTED` go in the `widget` error catalog.
2. **The handle (`packages/app/src/mount.ts`) on Effect** (installed `effect` 4.1.5; use that version's API names):
   - Each `mount(el)` is one scoped resource: acquire = load `mount-impl` and render; release = teardown. Unmount closes the scope.
   - On each mount the handle creates a `Deferred<WidgetApi>`, the box the widget fills, and passes it to `mountImpl`, which puts it on `Platform` as `platform.widget`.
   - `conciv.rpc(Panel)` returns `Panel`'s methods. Each call awaits the box raced against the mount scope, then calls the widget's function:
     - before any `mount()`: fails `NOT_MOUNTED`;
     - while mounting: waits until the widget fills the box;
     - after `unmount()`: a waiting or running call fails `UNMOUNTED` (the scope's interruption), never hangs.
   - Deleted from #1326's version: the `let` state, `refuse()` and its pre-rejected promises, `Promise.withResolvers`, the abort listeners and the signal-merging interceptor.
3. **`Platform` goes into the widget's context whole.** `ConcivApp` passes the `Platform` object once into the router context, instead of copying its fields. `notifyInteractive` and its copies in the router config, router context and app context are deleted; `ready` comes from the box.
4. **The widget fills the box once.** `RootChrome` exposes ONE panel API (`open`, `close`, `toggle`) that the fab, the hotkeys, the Escape handler and the box all call, so the panel rules exist once. It runs `Deferred.succeed(platform.widget, {panel, engine: {rebind}})` once, when mounted.
   - `rebind` with no bound engine (servers mode) fails with a catalog error instead of resolving as a silent no-op.
   - No oRPC handlers, no `MessageChannel`, nothing built inside `onMount` beyond that one call.
5. **Delete** the window command bus: `createEventBus`/`createEventBusClient`, `PANEL_PLUGIN_ID`, `PanelCommandEventMap` in `@conciv/types/event-bus`, and the `conciv:rebind` event, after a grep. Keep the report events hosts read (`CONNECTION_CHANGED_EVENT`, `DOCK_REVEAL_EVENT`, `PANEL_TOGGLED_EVENT`). Check `packages/unplugin/src/core/widget-module.ts`.
6. **Callers:**
   - `@conciv/plugin-ios` takes the handle's `rpc`. Every command is a real Effect step (`Effect.tryPromise` with a catalog error), so `close` finishes before `pick` starts. #1326 wrapped promises in `Effect.sync`, which broke that order.
   - The site's Try button opens and closes the panel through `rpc(Panel)`, so the site keeps working in this PR. Its "Opening…" state stays.
   - The skills `conciv-debug` and `conciv-setup`, and the READMEs.
7. **No Vite warm-up change.** Without oRPC there is no `.handler(` text in the widget, so main's warm-up stays. Prove it: `e2e/tanstack-start` and `e2e/tanstack-start-redact` pass.
8. **Tests:**
   - `packages/app/test/e2e/mount.e2e.test.ts`, folded into the existing mount journey (mind the budget):
     - `open()` right after `mount()`, before the widget is ready, opens the panel once it is;
     - `NOT_MOUNTED` before `mount()`;
     - a call waiting at `unmount()` fails `UNMOUNTED`;
     - two handles on one page: opening one leaves the other closed.
   - Typecheck and test every dependent of the changed packages with turbo's leading-dots selector (`--filter=...@conciv/app`, `--filter=...@internal/frontend-defaults`, `--filter=...@conciv/protocol`, `--filter=...@conciv/types`), one at a time.
9. **Changeset:** `@conciv/app`, `@conciv/plugin-ios`, `@conciv/types`, `@conciv/protocol`. It is a published API change; pre-1.0, no shim.

### PR 2: the site uses it

1. `apps/site/vite.config.ts`: `conciv()`.
2. `mount-live-widget.ts` is rewritten the TanStack way: no `router.subscribe`, no window listeners, no `.then().catch(console.error)`. The `/` route's `loaderDeps: ({search}) => ({try: search.try})` plus `loader` call `conciv.rpc(Panel).open()`/`close()`; the handle lives in the router context; errors go through evlog and the route's error handling. `createConciv({..., apiBase: ''})`. Delete `panel-commands.ts`, and the `busState`/`Opening…` state in `try-live-button.tsx` and `try-state.ts`.
3. Headless check on the dev site: the landing shows no "Authorize conciv"; Try opens the panel; Back closes it; `?try=1` on load opens it.

## Rulings

- 2026-12-02: the handle's shape stays `conciv.rpc(Panel)` / `conciv.rpc(Engine)`. Only #1315's implementation was the problem (its casts, the types written twice, the four layers of plumbing), not the shape.

- 2026-12-02 (evening): no oRPC for the handle (oRPC is the engine's backend API). The mount is an Effect scoped resource; the widget fills a `Deferred` box on `platform.widget`; `Platform` goes into the widget's context whole. #1326 is closed.
