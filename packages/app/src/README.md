# app/src

## Overview

Mounts the conciv widget into a shadow root on the host page. `createConciv` (`mount.ts`) is the handle the framework wrappers and the plugin loader use; `mountConciv` is the plain-script entry; `native-entry.ts` is the iOS native-page entry; `builtins.ts` lists the browser plugins the widget ships.

- `mount-impl.tsx:mountImpl` builds a `Platform` (the api base from `init`, else `window.__CONCIV_API_BASE__`, the `conciv-api-base` meta tag or a loopback or same-origin `?core=`; servers mode when there is none and plugins are given), passes it as an `'address'` `Platform.engine` (with `init.engineToken`), so the widget makes its one engine connection inside its tree and disposes it on unmount, or, when `init.engine` is given, a `'given'` one (a `ConnectedEngine`) with the connection and api base that `Engine` (`@conciv/protocol/widget`) carries (the api base is then taken only from it) (read through `OpaqueEngine.toInternal` of `@internal/frontend-app-api`; the widget opens no socket for it and never disposes it), sets `tab: 'claim'` when the host named the widget and `'fresh'` otherwise, passes `el` as `Platform.host` (`{kind: 'element', el, surface}`, `surface` `'dock'` or `'page'` from `settings.surface`), and makes `ConcivApp` from `@internal/frontend-defaults` under a `createRoot` whose dispose it returns as the unmount. It makes no host element, shadow root, listener or style tag: `PageHostProvider` in the widget tree does.
- `mount.ts:createConciv` is an Effect scoped resource per `mount(el)`: acquire loads `mount-impl` and renders, release tears down, `unmount()` closes the scope. Each mount makes a `createPanelProxy()` (`@conciv/protocol/widget`), passed to the widget as `Platform.panel`, and listens on `el` for `conciv:panel` (`PANEL_EVENT` of `@conciv/types/event-bus`, `detail` `'open'`, `'close'` or `'toggle'`, checked with `WidgetPanelCommandSchema`); each command goes to the proxy, which keeps the latest one until the widget is interactive. The scope's release removes the listener. `ConcivHandle` is `{mount, unmount}`.
- `native-entry.ts` owns the scope of `@conciv/plugin-ios/builtins` `builtins`, hands it a panel whose `open`/`close`/`toggle` dispatch `conciv:panel` on the mount element, composes its built-ins list in, hands its `grabProvider` and `apiBase` to `createConciv` with the `?conciv_auth_token=` query of the page url as the engine token, and mounts the widget on `[data-conciv-native-root]` (or `document.body`).
- Outside a production build, `builtins.ts` adds the `conciv.simulation.ui` built-in (`@internal/frontend-defaults/drive`), the widget half of drive mode; it runs only when the engine lists that plugin.

## Invariants

- `mount-impl.tsx` teardown - disposes the widget's root, which disposes an engine connection the widget made and frees what `PageHostProvider` added to the page; it never touches anything else inside `el`.
- `mount.ts:ConcivInit.id` - names the widget (`WidgetId` of `@conciv/protocol/schema/browser-tab`, `^[A-Za-z0-9_-]{1,64}$`); a named widget keeps its history in the engine, keyed by the id and its browser tab id, across a reload of the page, with no id it saves nothing; two widgets on one page must not share an id. An invalid id rejects `mount()` with `widget.INVALID_ID` before anything renders. `mountConciv` (the Vite plugin's page mount and the script tag) passes `id: 'conciv'`. `createConciv` is the one place the shell's `Platform.id` is made: `init.id` when given, else `widget_<uuid>` (fresh per handle, never persisted). `renderWidget` calls `mountImpl` right after the import with `{id, named}`; `mountImpl` gives a bound widget `Platform.id` and `navigation: 'stored'` when it was named, `'memory'` when not, and the shell claims its browser tab id inside the widget tree (`BrowserTabProvider` of `@internal/frontend-defaults`), holding the lock until `unmount()`; an id that may be shared or lost keeps its history in memory only. Servers mode keeps its memory history at the connect path.
- `mount.ts:createConciv.mount` - does nothing without a `document` or while a widget is mounted or mounting; resolves once the widget set itself as the proxy's target (`ready`), or when `unmount()` stops it first; a failed mount closes its scope and rejects with `widget.MOUNT_FAILED`.
- `mount.ts:createConciv.mount` - a `conciv:panel` event on `el` before `mount()` or after `unmount()` does nothing; one sent while the widget mounts runs once it is ready (only the latest is kept); a `detail` that is not a command is ignored.
- `mount-impl.tsx:mountImpl` - an `init.engine` our code did not make (`OpaqueEngine.createInstance`) is refused before anything is attached (`OPAQUE_WRONG_TYPE` / `OPAQUE_WRONG_VERSION`), so the mount rejects `widget.MOUNT_FAILED` with it as the cause.
- `mount.ts:createConciv` - two handles on one page are two widgets: a `conciv:panel` event reaches only the widget mounted on the element it was sent on.
- `mount.ts:mountConciv({plugins, logRedact, loginCode})` - does nothing inside a `data-conciv-capture` frame or when a `[data-conciv-script-root]` already exists; removes its element if the mount fails.
- `mount.ts:ConcivInit.loginCode` - a magic-link code the host already took from the URL (the unplugin's `startConcivWidget` does, before Next creates its router). `mountImpl` passes it on as `Platform.loginCode`; without it, the widget takes the code from the URL itself as it renders (`ConcivApp`, `@internal/frontend-defaults`).
- `native-entry.ts:readLauncher` - the launcher is `mascot` only when the `launcher` query parameter says so, otherwise `native`.
- `native-entry.ts` - on a `pagehide` that is not kept in the back-forward cache it unmounts the widget and closes the native service's scope.

## Side Effects

- `mount-impl.tsx:mountImpl` - leaves `window.__TSR_ROUTER__` alone: `createConcivRouter` (`@internal/frontend-defaults`) puts the host's back itself. It installs no plugin bridge: the page plugin installs its React bridge from its own `beforeRegister` (`packages/plugins/page/src/renderer.tsx:33`).
- `mount-impl.tsx:metaContent` - reads the `conciv-widget` meta tag when no `settings` are passed.

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/app` from the repo root (turbo builds the package and its dependencies first)
