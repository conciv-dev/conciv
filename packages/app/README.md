# @conciv/app

The shipped widget: the shell from `@internal/frontend-defaults` plus the browser plugins conciv ships, and the
bundle that mounts it on a host page.

## rpc transport

Every widget tab talks to the engine over ONE connection per `(tab, apiBase)`. `@conciv/client` is the only place
that opens it:

1. At boot it dials `/rpc-ws` with a bounded open
   timeout.
2. If the socket opens, that tab rides the websocket for core rpc AND every plugin's rpc
   for the rest of its life. Mid-session drops never change transport: the
   connection re-dials the websocket and `RetryLinkPlugin` re-issues the calls.
3. Every chat turn rides the same socket: `chat.send` streams the run, and a resubscribe after a drop
   resumes it from its last event id.

## Interface

- `package.json:exports["."]` - `dist/mount.js` with types in `dist/mount.d.ts`.
- `src/builtins.ts` - the browser plugins the widget ships, composed from the built-ins list each plugin package exports (the page and the terminal) plus the drive entry; it names no plugin id.
- `build` (`package.json`) runs `tsdown && vite build`. `tsdown.config.ts` emits only the declarations (`dist/mount.d.ts`).
- `vite.config.ts` - three Vite build environments, built in order by `builder.buildApp`.
  - `client`: the ESM bundle of `src/mount.ts` to `mount.js` (ES format, shared packages external). `@internal/frontend-defaults`, the private page plugin's built-ins list (`@internal/plugin-page/builtins`) and the private terminal plugin's (`@internal/plugin-terminal/builtins`) are bundled in: the `rolldownOptions.external` patterns do not match them.
  - `standalone`: the same `src/mount.ts` built with nothing external, to `dist/standalone/mount.js` and its chunks. It carries its own Solid, Ark, ui kits and `@conciv/*`, so a host whose own `solid-js` is on another major line can mount the widget at all: the host neither resolves nor compiles a file of the widget's. The unplugin serves it instead of `dist/mount.js` on such a host (`packages/unplugin/src/core/vite.ts`).
  - `widget`: one code-split ES build of `src/global-entry.ts` and `src/native-entry.ts` into shared chunks under `dist/widget/`, plus the classic-script loaders `conciv-widget.global.js` and `conciv-widget-native.global.js` that `import()` their entry chunk relative to `document.currentScript.src`. Rolldown cannot code-split IIFE output, so the loader is what keeps a plain `<script src>` working. No source maps. Serving a loader means serving `dist/widget/` beside it, same origin (module chunks need CORS cross-origin).
- Source: [src](./src/README.md).

## Invariants

- `uno.config.ts` scans only this package and packages it depends on (frontend-defaults, frontend-app-api, the ui-kits), so a class edit there rebuilds the widget through `^build` and the package has no `turbo.json`. It scans no plugin: every plugin, the built-ins page, terminal and iOS included, ships its own sheet.
- The shared Ark/Solid/Effect/`@conciv/*` packages stay external (the `client` environment's `rolldownOptions.external`); a second bundled copy splits the Solid/Ark context. Guarded by `test/unit/mount-impl.unit.test.ts`.
- The `standalone` output holds exactly one Solid, and the plugins the widget loads at runtime get that one: a plugin resolves no specifier of its own, it is handed the widget's own module namespaces (`packages/frontend-app-api/src/plugin/module.ts`), which in that output are the bundled copies. Guarded by `test/unit/mount-standalone.unit.test.ts`.

## Side Effects

- The package root (configs and manifest) has none. At runtime mounting creates a shadow root on the host page and sets `window.__TSR_ROUTER__` back to the host's value. Full list in [src/README.md](./src/README.md#side-effects).

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/app` from the repo root (turbo builds the package and its dependencies first)
