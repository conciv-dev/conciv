# Packages: what goes where, and why

Each side of conciv has the same four kinds of package:

| Kind       | Backend (the engine, node)   | Frontend (the widget, browser) | Holds                                                                                                                                                                                                                                                                                                     |
| ---------- | ---------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plugin API | `@conciv/backend-plugin-api` | `@conciv/frontend-plugin-api`  | what a plugin author imports: `Plugin.define`, the rpc contract helpers, the tool and context types. Public, stable, no implementation.                                                                                                                                                                   |
| App API    | `@conciv/backend-app-api`    | `@internal/frontend-app-api`   | the machinery behind the plugin API: the plugin host, the tool service, permissions, hooks (backend); the opaque definitions, plugin loading, persistence (frontend). Plugins never import these.                                                                                                         |
| Defaults   | `@conciv/backend-defaults`   | `@internal/frontend-defaults`  | the product with no plugin in it: the engine and its HTTP, rpc, MCP and login surface (`src/engine`), chat, code mode (backend); the shell, router, pane, composer, sessions and settings (frontend). Defaults ship NO plugin.                                                                            |
| App        | `@conciv/backend`            | `@conciv/app`                  | the shipped product: the defaults plus the plugins conciv ships, listed in one place (`backend/src` passes `plugins: [page]` to `createBackend`; `app/src/builtins.ts` lists the page and terminal renderers). `@conciv/app` also builds the widget bundle (`packages/app/dist/conciv-widget.global.js`). |

The rest:

- `packages/plugins/*`: one package per plugin (page, terminal, tanstack, ios, recorder, test-runner, try-it,
  whiteboard). A plugin's code lives only in its own package, engine part and browser part together, never in core,
  defaults or app. The page plugin's tools, connection and tab handling are in `@internal/plugin-page` (private, a built-in like the terminal, configured by its id `conciv.page`), and its rpc contract is `@conciv/protocol/page`; the engine
  knows nothing about tabs. pty is the exception that stays in the engine (`backend-defaults`).
- `@conciv/protocol` (the oRPC contract and shared schemas), `@conciv/types` (wire types), `@conciv/client` (the
  browser's engine connection and rpc client), `@conciv/home` (the per-user home registry, and the Node helpers for a project's state dir, its trusted browsers and the migration lock),
  `@conciv/harness` (harness adapters), `@conciv/serve` (the node HTTP server), `@conciv/simulation` (the
  simulation: the scripted agent and fixed network table, switched on with `CONCIV_SIMULATE`; and the driver side of
  the widget's drive mode, `@conciv/simulation/frontend`: with `CONCIV_DRIVE` set the engine listens on the manifest's
  `ui` endpoint and serves `uiContract` from `@conciv/protocol/simulation`, and asks
  the widget over its own engine socket; dev builds only), `@conciv/cli`, `@conciv/unplugin` and `@conciv/it` (the
  host-side install), the `ui-kit-*` packages, `@conciv/mascot`.
- `@internal/log` (private, inlined where it is used): the one way conciv logs, with a shared entry (`Log`, `log`), a
  browser entry (`./client`: the page and widget logger) and a Node entry (`./server`: the engine's log settings,
  drains, units, rpc events and the host loggers). Every other package logs only through it; `docs/agents/logging.md`.
- Test utilities (see Testing): `@conciv/backend-test-utils`,
  `@internal/frontend-test-utils`, `@internal/engine-kit` (the engine kit both backend-defaults' own tests and
  backend-test-utils use), `@internal/vitest-config`.
- `@internal/*` is private (never published, inlined where it is used); `@conciv/*` is published. The published set is
  every workspace package that is not `private`, read from the manifests (`readPublishedNames`,
  `packages/publish/src/guards.ts`); there is no list to update.

Rules that hold the layout:

- No dependency loop between workspace packages through ANY field: `dependencies`, `devDependencies`,
  `peerDependencies` and `optionalDependencies` all count (`conciv-publish check-dependency-loops`, CI repo checks).
  A loop through `devDependencies` alone is a loop too.
- Turbo order comes from real dependencies alone: every package task depends on `^build`, with no cross-package
  `pkg#task`, no `build:types` and no `kit-runtime` task. A build-order problem is fixed by a real dependency, never
  by a turbo edge (`conciv-publish check-turbo-depends-on`, CI repo checks). The root package depends on no workspace
  package: root scripts run a tool by its file (`pnpm conciv-publish`, `pnpm conciv-ci-shards`,
  `pnpm conciv-bundle-size`), so editing a tool selects only it.
- No module-level state anywhere, product or test code: no module-level `Map`/`Set`/`WeakMap`/`WeakSet`, no
  module-level `let`, no module-level engine, connection, store, queue or registry, no `globalThis` writes
  (`conciv/no-module-state`). State is created by its owner and passed in: an id maker made once at engine start
  (`Identifier.makeMaker()`), caches owned by the component that reads them. A constant lookup is an array or object
  literal. The one exception is the input modality tracking in `ui-kit-system/src/agent/modality.ts`,
  per-page state installed once per document, disabled per declaration line.
- No code exists for tests. A test reaches the product through what a user or host has (the rpc, the plugin API, the
  config); a test-only option, export or branch in product code is refused.
- Code that runs a plugin (the plugin host and what it loads) depends on Effect services (`FileSystem`, `Path`,
  `ChildProcessSpawner`, ours), never on Node modules, `glob` or `process`: Effect's `FileSystem.glob`, `Path` and
  `Equal.equals` do that work. Only the engine's assembly (`backend-defaults` `engine/runtime/plugin-runtime.ts`) provides
  the `@effect/platform-node` layers; a browser provides memory layers. Engine-only services that are Node by nature
  (the native file watcher, the npm installer) stay Node and are provided by the assembly.

## The design system

- `@conciv/ui-kit-system` is compound components wrapped around Ark UI: `X.Root`, `X.Trigger`, `X.Content`, ... with
  Ark's own part names and props (a hover card trigger's `value`, as Ark names it), the preset's classes, default
  positioning and the motion. It holds no composed component that takes the parts as props (a `trigger` prop, a
  `label` prop that builds the content).
- A composed component with props (data in, callbacks out) lives in a `styled/` folder: `ui-kit-chat/src/styled/`,
  `ui-kit-chat-tools/src/styled/`, `ui-kit-terminal/src/styled/`. For plugins it lives in `ctx.ui`
  (`packages/frontend-app-api/src/plugin/ui.tsx`, e.g. its `Tooltip`, composed from the kit's `Tooltip` parts).
- A kit part that needs more grows in place: several triggers for one hover card is the kit's `HoverCard` with
  `Trigger value`, never a new `HoverCardGroup` beside it. Check what Ark and zag already do (multi-trigger
  `value`, `triggerValue`) before designing an API.
- The maintainer's specific request is still needed for any change to these packages (root `AGENTS.md`).

## Untrusted input

- zod validates every untrusted input where it enters: rpc procedures declare `oc.input(...)` in
  `packages/protocol/src/contract.ts` (a plugin, in its own contract); plain Hono routes zod-parse each piece they read
  (body, params, query, headers), e.g. `ChunkFileSchema.safeParse(c.req.param('file'))` in
  `packages/backend-defaults/src/engine/api/widget-page.ts`.
