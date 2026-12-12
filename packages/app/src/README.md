# app/src

## Overview

Mounts the conciv widget into a shadow root on the host page. `createConciv(el, init)` (`mount.ts`) mounts at once and returns `{unmount}`; the framework wrappers and the plugin loader use it; `mountConciv` is the plain-script entry; `native-entry.ts` is the iOS native-page entry; `builtins.ts` lists the browser plugins the widget ships.

- `mount-impl.tsx:mountImpl` builds a `Platform` (the api base from `init`, else `window.__CONCIV_API_BASE__`, the `conciv-api-base` meta tag or a loopback or same-origin `?core=`; servers mode when there is none and plugins are given), makes the one engine connection of the mounted widget (`createBrowserEngine` of `@internal/frontend-defaults`), or, when `init.engine` is given, binds the connection and api base that `Engine` (`@conciv/protocol/widget`) carries (the api base is then taken only from it) (read through `OpaqueEngine.toInternal` of `@internal/frontend-app-api`, opening no socket and disposing nothing), and renders `ConcivApp` from `@internal/frontend-defaults`.
- `mount.ts:createConciv(el, init)` validates the id, calls `mountImpl(init, el)` (statically imported) and keeps its teardown in one `dispose` slot that `unmount()` runs once. A host talks to the widget with events on `el` (`@conciv/types/event-bus`): it dispatches `conciv:panel` and `conciv:engine` there and hears `conciv:connection-changed`, `conciv:panel-toggled` and `conciv:dock-reveal` there; `mountImpl` passes `el` as `Platform.element`.
- `native-entry.ts` owns the scope of `@conciv/plugin-ios/builtins` `builtins`, hands it the mount element `[data-conciv-native-root]` (or `document.body`), which it dispatches the app's commands on, composes its built-ins list in, hands its `grabProvider` and `apiBase` to `createConciv` with the `?conciv_auth_token=` query of the page url as the engine token, and mounts the widget on that element.
- Outside a production build, `builtins.ts` adds the `conciv.simulation.ui` built-in (`@internal/frontend-defaults/drive`), the widget half of drive mode; it runs only when the engine lists that plugin.

## Invariants

- `mount-impl.tsx` teardown - removes the shadow root's listeners, disposes the app render, then disposes the engine connection and removes the host element, even when the render's dispose throws.
- `mount.ts:ConcivInit.id` - names the widget (`WidgetId` of `@conciv/protocol/schema/browser-tab`, `^[A-Za-z0-9_-]{1,64}$`); a named widget keeps its history in the engine, keyed by the id and its browser tab id, across a reload of the page, with no id it saves nothing; two widgets on one page must not share an id. An invalid id makes `createConciv` throw `widget.INVALID_ID` before anything renders. `mountConciv` (the Vite plugin's page mount and the script tag) passes `id: 'conciv'`. `mountImpl` gives a bound widget `navigation: {widget: init.id}`; the widget claims its browser tab id inside its own tree (`@internal/frontend-defaults`, `createBrowserTabClaim`), so the lock is held until `unmount()` disposes the tree, and an id that may be shared or lost keeps its history in memory only; servers mode keeps its memory history at the connect path.
- `mount.ts:createConciv` - mounts at once and holds no promise; a remount is a new `createConciv` call. A failed mount throws from `createConciv`. `unmount()` runs the teardown once; a second call does nothing. An event dispatched on `el` before the widget's root chrome renders, or after `unmount()`, is not heard.
- `mount-impl.tsx:mountImpl` - an `init.engine` our code did not make (`OpaqueEngine.createInstance`) is refused before anything is attached (`OPAQUE_WRONG_TYPE` / `OPAQUE_WRONG_VERSION`), so `createConciv` throws it.
- `mount.ts:createConciv` - two calls on one page are two widgets: each hears only the events on its own element and sends its own there.
- `mount.ts:mountConciv({plugins, logRedact, loginCode})` - synchronous; does nothing without a `document`, inside a `data-conciv-capture` frame or when a `[data-conciv-script-root]` already exists; removes its element and rethrows if the mount fails.
- `mount.ts:ConcivInit.loginCode` - a magic-link code the host already took from the URL (the unplugin's `startConcivWidget` does, before Next creates its router). `mountImpl` passes it on as `Platform.loginCode`; without it, the widget takes the code from the URL itself as it renders (`ConcivApp`, `@internal/frontend-defaults`).
- `native-entry.ts:readLauncher` - the launcher is `mascot` only when the `launcher` query parameter says so, otherwise `native`.
- `native-entry.ts` - on a `pagehide` that is not kept in the back-forward cache it unmounts the widget and closes the native service's scope.

## Side Effects

- `mount-impl.tsx:mountImpl` - restores the host's `window.__TSR_ROUTER__` after the render and on teardown. It installs no plugin bridge: the page plugin installs its React bridge from its own `beforeRegister` (`packages/plugins/page/src/renderer.tsx:33`).
- `mount-impl.tsx:createShadowRoot` - attaches the open shadow root; while a selection starts inside the widget it sets a selection attribute on `document.documentElement` (styled by one `style[data-conciv-selection]` in `document.head`), and it stops editable-key events inside the widget from reaching the host page.
- `mount-impl.tsx:metaContent` - reads the `conciv-widget` meta tag when no `settings` are passed.

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/app` from the repo root (turbo builds the package and its dependencies first)
