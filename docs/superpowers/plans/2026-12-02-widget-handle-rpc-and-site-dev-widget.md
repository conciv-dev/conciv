# Widget handle API on oRPC, and the site runs its dev widget

> **Superseded (2026-12-02 evening)** by `2026-12-02-widget-handle-on-effect.md`. This plan's PR 1 (the handle on oRPC) shipped as #1326 and is closed: oRPC is the engine's backend API, and using it in the page needed a stack of hacks. Kept as the record of what not to do.

Rebuild plan for PR #1315 (`fix/site-dev-widget-rpc`, which replaced #1285). Do not reuse either branch. Its specs (`docs/specs/dev-widget-and-handle-rpc.md`, `docs/specs/widget-rpc.md`) were never pushed.

## What the work is for (from #1315 and #1285)

1. **Site dev:** `apps/site` runs conciv's dev widget (`conciv()` instead of `conciv({widget: false})`), and the try-it widget starts unbound (`apiBase: ''`), as in production, so the dev landing shows no "Authorize conciv".
2. **The handle reaches its own widget.** Today `createConciv()` returns `{mount, unmount, open, close, toggle, rebind}`:
   - `open`/`close`/`toggle` go through a page-wide window event bus (`@conciv/types/event-bus`, `createEventBusClient` with retries);
   - `rebind` dispatches a `conciv:rebind` window event.

   So two widgets on one page act on each other's commands, and a command sent before the app is listening is retried on a timer. The goal: a call goes to this handle's own widget, waits until it is interactive, and fails clearly when there is no widget.

3. Site: the Try button sets `?try=1`, and `mount-live-widget` opens the panel through the handle. `apps/site/src/lib/panel-commands.ts` goes.

## Why #1315 is slop

- **It hand-rolls an rpc layer beside the repo's rpc library.** It adds `WidgetApiRef<TApi>` refs with a `$$type`, a phantom `T?: TApi`, and a `methods` name list that repeats the type. `rpc()` builds the client with `Object.fromEntries(...) as TApi`, and `runCall` dispatches with `Reflect.get(apis, ref.id) as WidgetApiMethods<TApi>`: two casts. The repo already uses oRPC, which gives typed clients from a contract with no casts (`implement(contract)` + `createRouterClient`, as the engine router and the simulation's `uiContract` do).
- **The same API types are written twice:** `Panel`/`Engine` in `packages/app/src/mount.ts`, and `WidgetPanel`/`WidgetEngine` in `packages/frontend-defaults/src/app/widget-app.ts`.
- **Plumbing through four layers.** A `ref` callback goes through the router config, then the router context, then `RootChrome` (which calls `ref({open, close, toggle})`), then `handOver`, then an `OpaqueWidgetApp` versioned opaque type (built for plugin-facing extension points, not for one internal hand-off), then `Platform.ref`, then an Effect `Deferred`/`Scope`/`Fiber` in `mount-impl.tsx`, just to wait until the app is ready.
- **Three changes in one PR:** site dev wiring, a published API change (`ConcivHandle`, and `@conciv/plugin-ios`'s `builtins`), and the event-bus deletion.

## The plan

### PR 1: the handle's API is an oRPC contract served by its own widget

1. **The contract.** `widgetContract` with `panel.open`, `panel.close`, `panel.toggle` (no input, void output) and `engine.rebind` (input: `z.object({apiBase: z.string().min(1)})`). It goes where host-facing contracts live: `@conciv/protocol`, beside `uiContract` in its own file `widget.ts`, if the protocol package is the right home (it is published and wire-shaped). Decide by where `uiContract` sits. One definition; the types come from it.
2. **The router lives in the app.** `@internal/frontend-defaults` exports a `createWidgetRouter(...)` that `implement(widgetContract)`s each procedure against the shell's own state:
   - `panel.*` calls what `RootChrome`'s panel-command listeners call today (`openPanel`, `closePanel`, toggle; see `routes/__root.tsx` around the `panelCommands.on(...)` block);
   - `engine.rebind` calls the body of today's `conciv:rebind` listener in `frontend-defaults.tsx`, `BoundApp`. On `ServersApp`, rebind is a no-op, as today.

   The shell state is reached the Solid way: the router is created where that state is owned, and handed up once through `Platform` as **one** callback that receives the router, with no versioned opaque type. If a context-free hand-up is needed, the router itself is the value.

3. **Waiting and unmounting.** One oRPC middleware on the router awaits the widget's `interactive` promise (the existing `notifyInteractive` / `ready`) and rejects with `widgetErrors.UNMOUNTED()` once the mount is torn down (an `AbortSignal` from `mountImpl`'s teardown). A call before `mount()` rejects with `widgetErrors.NOT_MOUNTED()`. No Effect `Deferred`/`Scope`/`Fiber` for this; plain promises plus an `AbortSignal` are enough.
4. **The handle keeps the ruled shape `conciv.rpc(Panel)`** (maintainer, 2026-12-02: the shape is not up for change):
   - `ConcivHandle = {mount, unmount, rpc}`; usage `await conciv.rpc(Panel).open()`, `await conciv.rpc(Engine).rebind({apiBase})`.
   - `Panel` and `Engine` are refs exported from `@conciv/app`. Each ref **is** (or wraps) its oRPC contract (`widgetContract.panel`, `widgetContract.engine`): no `methods` name list and no phantom `T`. The type comes from the contract.
   - `rpc(ref)` returns oRPC's typed client for that ref's contract (`RouterContractClient<typeof ref.contract>`), built by oRPC from the router (`createRouterClient`) for this mount: no `Object.fromEntries(...) as TApi`, no `Reflect.get` dispatch, no casts.
   - The lazy chunk stays lazy: the client's link waits for the chunk and the router. Use oRPC's own link abstraction (an in-process link over the router once loaded). Check oRPC's docs for one before writing anything.
5. **Delete:**
   - the panel-command and rebind parts of `@conciv/types/event-bus` (keep only the report event names and details hosts read: `CONNECTION_CHANGED_EVENT`, `DOCK_REVEAL_EVENT`, `PANEL_TOGGLED_EVENT`, after a grep);
   - the `conciv:rebind` `WindowEventMap` augmentation;
   - `createEventBus`/`createEventBusClient` if nothing else uses them.

   Check `packages/unplugin/src/core/widget-module.ts`, which imports event-bus.

6. **Callers:**
   - `@conciv/plugin-ios` `builtins`/`client.tsx` takes the handle's `rpc`;
   - skills `conciv-debug` and `conciv-setup`;
   - the READMEs.
7. **Tests:**
   - `packages/app/test/e2e/mount.e2e.test.ts`: `rpc.panel.open()` before the app is interactive resolves once the panel is open; a call after `unmount()` rejects with UNMOUNTED; a call before `mount()` rejects with NOT_MOUNTED.
   - Two handles on one page: opening one leaves the other closed. This is the bug the event bus had.
   - Fold into the existing mount journey; mind the budget.
8. **Changeset:** `@conciv/app`, `@conciv/plugin-ios`, `@conciv/types`, and `@conciv/protocol` if it holds the contract. It is a published API change; pre-1.0, no shim.

### PR 2: the site uses it

1. `apps/site/vite.config.ts`: `conciv()`.
2. `mount-live-widget.ts`: `createConciv({..., apiBase: ''})`. `followTryParam` calls `conciv.rpc.panel.open()`/`close()` on `?try` changes and logs a failure. Delete `panel-commands.ts`, and the `busState`/`Opening…` state in `try-live-button.tsx` and `try-state.ts`.
3. Headless check on the dev site: the landing shows no "Authorize conciv"; Try opens the panel; Back closes it; `?try=1` on load opens it.

## Rulings

- 2026-12-02: the handle's shape stays `conciv.rpc(Panel)` / `conciv.rpc(Engine)`. Only #1315's implementation was the problem (its casts, the types written twice, the four layers of plumbing), not the shape.
