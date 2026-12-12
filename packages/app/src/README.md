# app/src

## Overview

Mounts the conciv widget into a shadow root on the host page. `mountConciv(el, init)` (`mount.ts`) mounts one widget on `el` and returns `{unmount}`; the framework wrappers and the plugin loader use it. `startConciv` is the plain-script entry; `native-entry.ts` is the iOS native-page entry; `builtins.ts` lists the browser plugins the widget ships.

- `mount-impl.tsx:mountImpl` builds a `Platform` (the api base from `init`, else `window.__CONCIV_API_BASE__`, the `conciv-api-base` meta tag or a loopback or same-origin `?core=`; servers mode when there is none and plugins are given), makes the one engine connection of the mounted widget (`createBrowserEngine` of `@internal/frontend-defaults`), or, when `init.engine` is given, binds the connection and api base that `Engine` (`@conciv/protocol/widget`) carries (the api base is then taken only from it) (read through `OpaqueEngine.toInternal` of `@internal/frontend-app-api`, opening no socket and disposing nothing), and renders `ConcivProvider` from `@internal/frontend-defaults` around the `Shell` it loads with `import('@internal/frontend-defaults/shell')` (a `createResource`; the shell is its own chunk).
- `mount.ts:mountConciv` loads `mount-impl` and calls `mountImpl(el, init)`, which returns the dispose of one `render`; `unmount()` stops a load still in flight and calls that dispose. Everything a mount owns (the engine connection, the host element, the shadow root and its listeners, the browser tab claim, the `window.__TSR_ROUTER__` restore) is created inside that render and released by its `onCleanup`.
- The host talks to the widget with events on `el` (`@conciv/types/event-bus`): in, `conciv:panel` (`'open' | 'close' | 'toggle'`) and `conciv:engine` (`{apiBase}`), each detail parsed with zod; out, `conciv:connection-changed`, `conciv:panel-toggled` and `conciv:dock-reveal`, dispatched on `el` with `bubbles` and `composed`, so a `window` listener hears them too. An event sent before the widget listens is dropped; the widget reports its panel state once after it mounts (`conciv:panel-toggled`), and listens from then on.
- `native-entry.ts` owns the scope of `@conciv/plugin-ios/builtins` `builtins`, hands it the mount element, composes its built-ins list in, hands its `grabProvider` and `apiBase` to `mountConciv` with the `?conciv_auth_token=` query of the page url as the engine token, and mounts the widget on `[data-conciv-native-root]` (or `document.body`).
- Outside a production build, `builtins.ts` adds the `conciv.simulation.ui` built-in (`@internal/frontend-defaults/drive`), the widget half of drive mode; it runs only when the engine lists that plugin.

## Invariants

- `mount-impl.tsx` teardown - the render's dispose runs every `onCleanup` of the mount: the app, the shadow root's listeners, the tab claim's scope, the host element and the engine connection.
- `mount.ts:ConcivInit.id` - names the widget (`WidgetId` of `@conciv/protocol/schema/browser-tab`, `^[A-Za-z0-9_-]{1,64}$`); a named widget keeps its history in the engine, keyed by the id and its browser tab id, across a reload of the page, with no id it saves nothing; two widgets on one page must not share an id. An invalid id reports `widget.INVALID_ID` through `reportError` and mounts nothing. `startConciv` (the Vite plugin's page mount and the script tag) passes `id: 'conciv'`. `mountImpl` claims a named widget's browser tab id (`claimWidgetTab`, `claimBrowserTab` of `@internal/frontend-defaults` over sessionStorage and `navigator.locks`) as a `createResource` in a scope the render closes on cleanup, and renders `ConcivProvider` and `Shell` once the claim answered and the shell chunk loaded, so the lock is held until `unmount()` (an unmount while the claim is pending releases it) and the id is known at render (`Platform.browserTab`); `mountImpl` gives a bound widget `navigation: {widget: init.id, persist}`, `persist` being the claim's (false for an id that may be shared or lost, which keeps its history in memory only); servers mode keeps its memory history at the connect path.
- `mount.ts:mountConciv` - does nothing without a `document`; one call mounts one widget and keeps no "already mounted" state, so a remount is a new call. A failed mount reports through `reportError`.
- `mount-impl.tsx:mountImpl` - an `init.engine` our code did not make (`OpaqueEngine.createInstance`) is refused before anything is attached (`OPAQUE_WRONG_TYPE` / `OPAQUE_WRONG_VERSION`) and reported through `reportError`.
- `mount.ts:mountConciv` - two calls on one page are two widgets: an event reaches only the widget mounted on the element it was sent to. A rebind the widget refuses (`NO_ENGINE_TO_REBIND`, `CANNOT_BIND`) goes to the widget log.
- `mount.ts:startConciv({plugins, logRedact, loginCode})` - does nothing inside a `data-conciv-capture` frame or when a `[data-conciv-script-root]` already exists.
- `mount.ts:ConcivInit.loginCode` - a magic-link code the host already took from the URL (the unplugin's `startConcivWidget` does, before Next creates its router). `mountImpl` passes it on as `Platform.loginCode`; without it, the widget takes the code from the URL itself as it renders (`ConcivProvider`, `@internal/frontend-defaults`).
- `native-entry.ts:readLauncher` - the launcher is `mascot` only when the `launcher` query parameter says so, otherwise `native`.
- `native-entry.ts` - on a `pagehide` that is not kept in the back-forward cache it unmounts the widget and closes the native service's scope.

## Side Effects

- `mount-impl.tsx:mountImpl` - restores the host's `window.__TSR_ROUTER__` after `Shell` makes its router and on teardown. It installs no plugin bridge: the page plugin installs its React bridge from its own `beforeRegister` (`packages/plugins/page/src/renderer.tsx:33`).
- `mount-impl.tsx:createShadowRoot` - attaches the open shadow root; while a selection starts inside the widget it sets a selection attribute on `document.documentElement` (styled by one `style[data-conciv-selection]` in `document.head`), and it stops editable-key events inside the widget from reaching the host page.
- `mount-impl.tsx:metaContent` - reads the `conciv-widget` meta tag when no `settings` are passed.

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/app` from the repo root (turbo builds the package and its dependencies first)
