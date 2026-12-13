# app/src

## Overview

Mounts the conciv widget into a shadow root on the host page. `createConciv` (`mount.ts`) is the handle the framework wrappers and the plugin loader use; `mountConciv` is the plain-script entry; `native-entry.ts` is the iOS native-page entry; `builtins.ts` lists the browser plugins the widget ships.

- `mount-impl.tsx:mountImpl` builds a `Platform` (the api base from `init`, else `window.__CONCIV_API_BASE__`, the `conciv-api-base` meta tag or a loopback or same-origin `?core=`; servers mode when there is none and plugins are given), passes it as an `'address'` `Platform.engine` (with `init.engineToken`), so the widget makes its one engine connection inside its tree and disposes it on unmount, or, when `init.engine` is given, a `'given'` one (a `ConnectedEngine`) with the connection and api base that `Engine` (`@conciv/protocol/widget`) carries (the api base is then taken only from it) (read through `OpaqueEngine.toInternal` of `@internal/frontend-app-api`; the widget opens no socket for it and never disposes it), sets `tab: 'claim'` when the host named the widget and `'fresh'` otherwise, and renders `ConcivApp` from `@internal/frontend-defaults`.
- `mount.ts:createConciv` is an Effect scoped resource per `mount(el)`: acquire loads `mount-impl` and renders, release tears down, `unmount()` closes the scope. Each mount makes a `Deferred<WidgetApi>` (`@conciv/protocol/widget`), the box the widget fills once it is interactive (`platform.widget`). `rpc(PanelDefinition)` (the ref `PanelDefinition` is exported here) gives the box's `panel`: each call awaits the box inside the mount scope, then runs the widget's function.
- `native-entry.ts` owns the scope of `@conciv/plugin-ios/builtins` `builtins`, hands it the handle's `rpc`, composes its built-ins list in, hands its `grabProvider` and `apiBase` to `createConciv` with the `?conciv_auth_token=` query of the page url as the engine token, and mounts the widget on `[data-conciv-native-root]` (or `document.body`).
- Outside a production build, `builtins.ts` adds the `conciv.simulation.ui` built-in (`@internal/frontend-defaults/drive`), the widget half of drive mode; it runs only when the engine lists that plugin.

## Invariants

- `mount-impl.tsx` teardown - removes the shadow root's listeners, disposes the app render (which disposes an engine connection the widget made), then removes the host element, even when the render's dispose throws.
- `mount.ts:ConcivInit.id` - names the widget (`WidgetId` of `@conciv/protocol/schema/browser-tab`, `^[A-Za-z0-9_-]{1,64}$`); a named widget keeps its history in the engine, keyed by the id and its browser tab id, across a reload of the page, with no id it saves nothing; two widgets on one page must not share an id. An invalid id rejects `mount()` with `widget.INVALID_ID` before anything renders. `mountConciv` (the Vite plugin's page mount and the script tag) passes `id: 'conciv'`. `createConciv` is the one place the shell's `Platform.id` is made: `init.id` when given, else `widget_<uuid>` (fresh per handle, never persisted). `renderWidget` calls `mountImpl` right after the import with `{id, named}`; `mountImpl` gives a bound widget `Platform.id` and `navigation: 'stored'` when it was named, `'memory'` when not, and the shell claims its browser tab id inside the widget tree (`BrowserTabProvider` of `@internal/frontend-defaults`), holding the lock until `unmount()`; an id that may be shared or lost keeps its history in memory only. Servers mode keeps its memory history at the connect path.
- `mount.ts:createConciv.mount` - does nothing without a `document` or while a widget is mounted or mounting; resolves once the widget filled its box, or when `unmount()` stops it first; a failed mount closes its scope and rejects with `widget.MOUNT_FAILED`.
- `mount.ts:createConciv.rpc` - every failure is a `widget` catalog error: before any `mount()` (or after `unmount()`) a call rejects `NOT_MOUNTED`; while mounting it waits for the box; a call waiting or running at `unmount()` rejects `UNMOUNTED` (the scope's interruption) and never hangs.
- `mount-impl.tsx:mountImpl` - an `init.engine` our code did not make (`OpaqueEngine.createInstance`) is refused before anything is attached (`OPAQUE_WRONG_TYPE` / `OPAQUE_WRONG_VERSION`), so the mount rejects `widget.MOUNT_FAILED` with it as the cause.
- `mount.ts:createConciv` - two handles on one page are two widgets: a call reaches only the widget its own handle mounted.
- `mount.ts:mountConciv({plugins, logRedact, loginCode})` - does nothing inside a `data-conciv-capture` frame or when a `[data-conciv-script-root]` already exists; removes its element if the mount fails.
- `mount.ts:ConcivInit.loginCode` - a magic-link code the host already took from the URL (the unplugin's `startConcivWidget` does, before Next creates its router). `mountImpl` passes it on as `Platform.loginCode`; without it, the widget takes the code from the URL itself as it renders (`ConcivApp`, `@internal/frontend-defaults`).
- `native-entry.ts:readLauncher` - the launcher is `mascot` only when the `launcher` query parameter says so, otherwise `native`.
- `native-entry.ts` - on a `pagehide` that is not kept in the back-forward cache it unmounts the widget and closes the native service's scope.

## Side Effects

- `mount-impl.tsx:mountImpl` - leaves `window.__TSR_ROUTER__` alone: `createConcivRouter` (`@internal/frontend-defaults`) puts the host's back itself. It installs no plugin bridge: the page plugin installs its React bridge from its own `beforeRegister` (`packages/plugins/page/src/renderer.tsx:33`).
- `mount-impl.tsx:createShadowRoot` - attaches the open shadow root; while a selection starts inside the widget it sets a selection attribute on `document.documentElement` (styled by one `style[data-conciv-selection]` in `document.head`), and it stops editable-key events inside the widget from reaching the host page.
- `mount-impl.tsx:metaContent` - reads the `conciv-widget` meta tag when no `settings` are passed.

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/app` from the repo root (turbo builds the package and its dependencies first)
