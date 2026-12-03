# TanStack devtools panel: implementation plan

Spec: `docs/specs/tanstack-devtools-panel.md`. Read it first. Every decision there is Omri's and is not reopened here.
Prior art: branch `spike/tanstack-devtools-panel`: 449fe039bb (Router route), 48b4b036a3 (timing probe). It is a sketch:
read it, do not copy it.
First review: `.scratch/plan-review.md` (Opus, NEEDS-REVISION). Its findings are folded in below, marked (R1-n).

## Pending Omri (the executor does not start until each is answered here)

- Version floors (spec open question 1). Proposed: the catalog's `@tanstack/react-router-devtools` pin, and
  `@tanstack/react-query-devtools` 5.107.1.
- Query close control (spec open question 2). Proposed: pass no `onClose`.
- Per-commit perf budget (spec open question 3). Proposed: 0.05ms median added per commit.

## Scope

Changes are limited to:

- `packages/plugins/tanstack`;
- `packages/plugins/page` (the reactive `rootFibers()`);
- the `ReactTree` doc in `packages/frontend-plugin-api/src/page.ts` (documentation only, no signature change);
- the catalog entry for `@tanstack/react-query-devtools`.

Nothing else. If a task seems to need another file in a core package, or a Vite `config` hook (R1-6), stop and report.

## Facts (verified against the code and the installed packages; re-verify anything you rely on)

- Bundler hooks: `ctx.bundler.transform((editor) => editor.add({resolveId, load}))`
  (`packages/backend-plugin-api/src/effect/bundler.ts:20-31`, used at `packages/plugins/design/src/design.ts:127`).
  Under Vite they run in the host dev server (`packages/unplugin/src/unplugin.ts:181`).
- Vite serves a `\0` virtual id at `/@id/__x00__<id>` (proven in `packages/unplugin/test/it/vite.it.test.ts:145-146`).
- Router devtools core, `@tanstack/router-devtools-core` 1.168.2:
  - `new TanStackRouterDevtoolsPanelCore({router, routerState, shadowDOMTarget, ...})`;
  - methods `mount(el)`, `unmount()`, `setRouter`, `setRouterState`;
  - ESM entry `exports["."].import.default`;
  - bare imports only `@tanstack/router-core`, `goober`, `clsx`.
- Query devtools core (`@tanstack/query-devtools`, not installed until task 1) (R1-3):
  - The class is `TanstackQueryDevtoolsPanel`. `@tanstack/react-query-devtools`'s `ReactQueryDevtoolsPanel` constructs
    it with `client`, `queryFlavor: "React Query"`, `version: "5"`, `onlineManager`, `buttonPosition`, `position`,
    `initialIsOpen`, `errorTypes`, `shadowDOMTarget`, `trustedTypesPolicy`, `onClose`, `hideDisabledQueries` and
    `theme`, and calls `setClient` when the client changes.
  - `mount` throws if already mounted and `unmount` throws if not mounted, so cleanup must run exactly once.
  - It bundles Solid, Kobalte and its own query-core; it has no bare imports.
  - Its `exports` has no `./package.json` subpath, so `resolve('<core>/package.json')` throws.
- `window.__TSR_ROUTER__` is set by router-core in the browser at construction
  (`@tanstack/router-core/dist/esm/router.js:641`), and is present when the plugin starts (spike 48b4b036a3).
- React's root appears about 250ms after the plugin starts (spike 48b4b036a3). `rootFibers()` today is a plain call
  (`packages/plugins/page/src/react.ts:321-348`). The page plugin already hooks commits (`subscribeCommits`, :498).
- `Panel.list` runs inside a `createMemo` (`packages/frontend-app-api/src/plugin/panels.tsx:61-66`). It must return the
  same tab object each run, and `pinned: true` (R1-12) (`registries.ts:105-110`, test-runner :344).
- The plugin's existing `bundler.status` follow: `packages/plugins/tanstack/src/tools.ts:54-58`.

## Tasks (one commit each)

### 1. Manifest and catalog (first, so the query packages exist to read) (R1-3, R1-5)

- In `peerDependencies`, add `@tanstack/react-router-devtools` and `@tanstack/react-query-devtools`, both optional in
  `peerDependenciesMeta`, at the floors Omri picked.
- Add both as `devDependencies` with `catalog:`. Add `@tanstack/react-query-devtools` to the catalog at the picked
  version.
- Run `pnpm install`, then `pnpm conciv-publish check-dependency-loops`.

### 2. Reactive `rootFibers()` (page plugin)

- The page plugin keeps the current roots as reactive state it owns, updated from its existing commit hook only when the
  set of roots differs from the last one (compare by identity; normally one root). No fiber walk in the hook.
- Use an allowed primitive (`createStore` with `reconcile`, or a `@solid-primitives` helper). No raw `createSignal` or
  `createEffect`. No module-level state: the state is created where `makeReactTree` runs and owned by the plugin's
  setup.
- `makeReactTree`'s `rootFibers` reads that state, so callers in a computation are tracked. When the hook is
  unavailable it keeps today's answer (known roots, else the DOM scan) and is simply never updated.
- Document "reactive" on `rootFibers` in `packages/frontend-plugin-api/src/page.ts`, in the doc style of that file.
- Tests in `packages/plugins/page`:
  - e2e: a reader re-runs when a React root mounts and when it unmounts, and not on a commit that keeps the roots.
  - perf (`*.perf.e2e.test.tsx`): the added cost per commit stays within the budget Omri picked.

### 3. Engine part: the rpc answer and the virtual module

- In the plugin's own rpc (`src/rpc.ts`), add a procedure that answers `{router: boolean, query: boolean}`. Each is true
  only when the bundler status is `connected` and that wrapper resolves from `ctx.location.directory`.
- Bundler hooks for `virtual:conciv-tanstack-devtools`, registered from `src/tanstack.ts`:
  - Resolve a core through its wrapper: resolve the wrapper's main file from the project, then the core's main file from
    the wrapper's, then walk up to the directory whose `package.json` `name` is the core. Emit that directory as the
    specifier and let Vite apply its own conditions (R1-3). No `<core>/package.json` resolve.
  - Emit `router` (the core namespace or `null`) and `query` (the core namespace or `null`).
  - Re-export `onlineManager` as a bare `export {onlineManager} from '@tanstack/react-query'` (R1-4).
  - A failed resolution is a `null` export, never a thrown load.
- Split per core if one module failing would hide both tabs (R1-14): `virtual:conciv-tanstack-devtools/router` and
  `/query`.

### 4. Browser part: the panels

- **Router:** read `window.__TSR_ROUTER__` through the plugin's existing router guard.
- **Query client:** `createMemo(() => findQueryClient(tree))` over the reactive `rootFibers()`. Export
  `findQueryClient` within the plugin.
- **Rpc answer:** a `createResource` over the rpc, read once per engine connection.
- **Tabs:** one cached `pinned: true` tab object per devtool. `list` returns it when the object is found and the rpc
  answer says yes; otherwise `[]`.
- **Mounting:** import the module only inside the panel, when it renders. Validate it with zod (R1-14): the core class is
  a function; `onlineManager` is an object with `subscribe` and `isOnline` functions. Construct the core as the React
  wrapper does, with `shadowDOMTarget` set to the element's shadow root. Mount and unmount in one Solid owner (a ref
  plus `onMount`/`onCleanup`), exactly once (R1-3, R1-14).
- **Router state:** subscribe to the router's store as `useRouterState` does
  (`router.stores.__store.subscribe(() => core.setRouterState(router.state))`, unsubscribe on cleanup) (R1-9). Check
  that `stores.__store` exists at the picked floor.
- **Narrow message:** the panel is a size container. Below `@lg` it shows "The devtools need more room. Drag the pane's
  edge to widen it."; above it, the devtools. UnoCSS classes only.

### 5. Tests in `packages/plugins/tanstack`

Read AGENTS.md "Testing" in full first.

- `vite.config.ts`: a small Vite plugin that runs the plugin's own `resolveId`/`load` (imported from `src` by relative
  path) so vitest's dev server serves the virtual module (R1-7). This is test config, not product code. If it needs a
  new export from any package, stop and report.
- e2e, browser mode, after `packages/react/test/e2e/react.e2e.test.ts`:
  - The plugin starts first. A real React app then mounts with a real `createRouter` and a real `QueryClient`.
  - Both tabs list, open, and show the app's routes and cached queries.
  - A page with neither lists neither tab.
  - No module request happens before a tab opens. Assert through what the test can see (the tab and its content); if
    "no request" can only be checked by reading the DOM or performance entries, stop and report.
- The rpc answer: an `it` case with `createEngine`, folded into `test/it/tools.it.test.ts` if it fits.
- The test budget is 6 and all 6 are used (R1-8): follow AGENTS.md's four-step account before raising it.

### 6. Manual check (required; screenshots in the report folder)

- Use a throwaway Vite + React app under `.scratch` that does NOT render its own devtools, with TanStack Router and a
  `QueryClient`, and the conciv Vite plugin with the tanstack plugin (R1-6, R1-10). Do not commit it.
- Headless Playwright. Check and screenshot:
  - the Router tab open;
  - the Query tab open;
  - the narrow message at a pane under 512px;
  - no full page reload on the first open;
  - a clean console.
- If Vite reloads the page, stop and report (spec open question 4).

## Gates (run before every commit, in this order) (R1-15)

- `TURBO_CONCURRENCY=70% turbo run typecheck --filter=@conciv/plugin-tanstack --filter=@conciv/plugin-page`
- `TURBO_CONCURRENCY=70% turbo run test --filter=@conciv/plugin-tanstack --filter=@conciv/plugin-page`
- `pnpm lint`, `pnpm format`
- `pnpm exec fallow audit --format json --quiet --explain --gate-marker agent` (fix anything introduced)
- A changeset naming `@conciv/plugin-tanstack` and `@conciv/plugin-page`
  (`pnpm conciv-publish check-changesets --require-coverage --base origin/main`)
- Perf, once at the end: the page package's perf project.

## Style (AGENTS.md, HARD)

- Functions, not classes. Constructing the devtools cores' classes is fine.
- No IIFEs. Zero comments. No `any`, `as` or non-null `!`.
- No module-level state. No identifier ending in `Of`. No em dashes.
- es-toolkit for collection work. oxfmt style.
- Effect in the engine part, as the rest of the plugin.
- Solid: no raw `createSignal`/`createEffect`.

## Done means

- All gates green on the final commit.
- The report is written and the screenshots are taken.
- Everything is committed locally. Do NOT push. Do NOT open a PR.
