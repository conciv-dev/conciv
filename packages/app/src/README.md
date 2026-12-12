# app/src

## Overview

Mounts the conciv widget into a shadow root on the host page. `createConciv` (`mount.ts`) is the handle the framework wrappers and the plugin loader use; `mountConciv` is the plain-script entry; `native-entry.ts` is the iOS native-page entry; `widget.ts` is the chunk `mount` loads: the browser plugins the widget ships (`builtins`) and `mountWidget` of `@internal/frontend-defaults`.

- `mount.ts:createConciv.mount` loads `widget.ts` with a dynamic import and calls `mountWidget({page: el}, ...)`: a browser engine at the api base from `init`, else `window.__CONCIV_API_BASE__`, the `conciv-api-base` meta tag or a loopback or same-origin `?core=` (servers mode when there is none and plugins are given), the `conciv-widget` meta tag's settings when no `settings` are passed, and `navigation: {widget: init.id, tab: 'claim'}` for a named widget. Everything the widget makes it makes in its own Solid tree (`widget.tsx` of `@internal/frontend-defaults`), so `unmount()` is that tree's disposal.
- `mount.ts:createConciv.rpc` - `rpc(PanelDefinition)` / `rpc(EngineDefinition)` (the refs `PanelDefinition` and `EngineDefinition` are exported here) wait for the mounted widget's `parts` (`WidgetApi` of `@conciv/protocol/widget`), then run the widget's function.
- `native-entry.ts` calls `builtins` of `@conciv/plugin-ios/builtins` with the handle's `rpc`, composes its built-ins list in, hands its `grabProvider` and `apiBase` to `createConciv` with the `?conciv_auth_token=` query of the page url as the engine token, and mounts the widget on `[data-conciv-native-root]` (or `document.body`).
- Outside a production build, `widget.ts` adds the `conciv.simulation.ui` built-in (`@internal/frontend-defaults/drive`), the widget half of drive mode; it runs only when the engine lists that plugin.

## Invariants

- `mount.ts:ConcivInit.id` - names the widget (`WidgetId` of `@conciv/protocol/schema/browser-tab`, `^[A-Za-z0-9_-]{1,64}$`); a named widget keeps its history in the engine, keyed by the id and its browser tab id, across a reload of the page, with no id it saves nothing; two widgets on one page must not share an id. An invalid id rejects `mount()` with `widget.INVALID_ID` before anything renders. `mountConciv` (the Vite plugin's page mount and the script tag) passes `id: 'conciv'`. The widget claims a named widget's browser tab id (`BrowserTabProvider` of `@internal/frontend-defaults`, over sessionStorage and `navigator.locks`) and holds the lock until `unmount()`.
- `mount.ts:createConciv.mount` - does nothing without a `document` or while a widget is mounted or mounting; resolves once the widget's `parts` are ready, or when `unmount()` stops it first; a failed load or render rejects with `widget.MOUNT_FAILED` and leaves nothing mounted.
- `mount.ts:createConciv.rpc` - every failure is a `widget` catalog error: before any `mount()` (or after `unmount()`) a call rejects `NOT_MOUNTED`; while mounting it waits for the parts; a call waiting or running at `unmount()` rejects `UNMOUNTED` and never hangs. A widget's own rejection (`NO_ENGINE_TO_REBIND`, `CANNOT_BIND`) passes through unchanged.
- `mount.ts:createConciv` - two handles on one page are two widgets: a call reaches only the widget its own handle mounted.
- `mount.ts:mountConciv({plugins, loginCode})` - does nothing inside a `data-conciv-capture` frame or when a `[data-conciv-script-root]` already exists; removes its element if the mount fails; returns the handle it mounted.
- `mount.ts:ConcivInit.loginCode` - a magic-link code the host already took from the URL (the unplugin's `startConcivWidget` does, before Next creates its router); without it, the widget takes the code from the URL itself as it renders.
- `native-entry.ts:readLauncher` - the launcher is `mascot` only when the `launcher` query parameter says so, otherwise `native`.
- `native-entry.ts` - on a `pagehide` that is not kept in the back-forward cache it unmounts the widget and disposes the native service.

## Side Effects

- `mountWidget` (`@internal/frontend-defaults`) restores the host's `window.__TSR_ROUTER__` after the render and on unmount, attaches the open shadow root, keeps a selection that starts inside the widget inside it, and stops editable-key events inside the widget from reaching the host page.

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/app` from the repo root (turbo builds the package and its dependencies first)
