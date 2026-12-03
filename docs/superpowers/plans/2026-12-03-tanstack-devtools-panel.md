# TanStack devtools panel: implementation plan

Spec: `docs/specs/tanstack-devtools-panel.md`. Read it first. Every decision there is Omri's and is not reopened here.
Prior art: branch `spike/tanstack-devtools-panel`: 449fe039bb (Router route), 48b4b036a3 (timing probe). It is a sketch:
read it, do not copy it.
First review: `.scratch/plan-review.md` (Opus, NEEDS-REVISION). Its findings are folded in below, marked (R1-n).

## Decisions

- Omri (2026-12-03, "I agree to your stuff"): floors = catalog `@tanstack/react-router-devtools` pin and
  `@tanstack/react-query-devtools` 5.107.1; query panel gets no `onClose`.
- Claude under Omri's delegation (recorded in the spec, reviewed on the PR): re-search on tab open; a late provider
  inside a rendered root is not seen (README says so); perf budget as totals with the page plugin off against on.
- Second review: `.scratch/plan-review-2.md`. Its findings are folded in, marked (R2-n).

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

### 2. Reactive `rootFibers()` (page plugin) (R2-1, R2-3, R2-8)

- State: the set of React `FiberRoot`s (the second argument of `onCommitFiberRoot`, stable across commits) whose
  `current.memoizedState.element != null` and `isDehydrated !== true` (bippy's own rendered test). Never store
  `.current`: it is the alternate after the next commit.
- The commit handler looks only at the committed root: membership check and the predicate, constant time, and writes
  the state only when that root's membership flips. No array built per commit, no fiber walk.
- Seed the set when it is created (R3-B1): bippy's `_fiberRoots` (already imported in `react.ts`), filtered by the
  same predicate, as `from`'s initial value (or the store's). An app rendered before setup is in the set at once.
- Add the handler through `subscribeCommits` (`react.ts:498-511`); bippy allows several handlers. When the hook is
  unavailable (`ok: false`) keep today's answer (known roots, else the DOM scan), never updated.
- Primitive: Solid's `from(producer)` (preferred) or `createStore` plus `reconcile`. No raw `createSignal`/`createEffect`.
  No module-level state: create it inside `makeReactTree`, which runs in setup (`renderer.tsx:163`). `makeReactTree`
  returns, or takes, the unsubscribe, and the dispose at `renderer.tsx:166-169` calls it.
- Only the contract method in `makeReactTree` reads the state, mapping the set to each root's `.current` at read time.
  The module function `rootFibers` in `react.ts` stays plain (`redacted-url.ts:34` and the host's `untrack` call use it).
- Document "reactive" on `rootFibers` in `packages/frontend-plugin-api/src/page.ts`, in that file's doc style.
- Tests in `packages/plugins/page`:
  - e2e: a reader re-runs when a React root mounts and when it unmounts, and not on a commit that keeps the roots.
    Import the page plugin before `react-dom/client`, or `import()` `react-dom/client` after the plugin starts (R2-3):
    the vite config has no React Refresh preamble to install the hook early.
  - perf (`test/e2e/*.perf.e2e.test.tsx`) (R2-4): the same React app renders 2,000 commits with the same roots
    (`flushSync`), page plugin off against on; compare totals. Write the measured totals into the report and set the
    budget from them (the ratio measured plus a margin you state). Add `"test:perf": "vitest run --project perf"` to
    `packages/plugins/page/package.json`, as `frontend-defaults` has.

### 3. Engine part: the rpc answer and the two virtual modules (R2-6)

- One pure function of the project directory, no `ctx`: per devtool, "the core's entry directory, or null". It resolves
  the wrapper's main file from the project, the core's main file from the wrapper's, then walks up to the directory
  whose `package.json` `name` is the core (R1-3; no `<core>/package.json` resolve). For query it also requires
  `@tanstack/react-query` to resolve from the project.
- Hooks, also a pure function of the directory (so the test Vite plugin can reuse them), registered from `src/tanstack.ts`
  through `ctx.bundler.transform`:
  - `virtual:conciv-tanstack-devtools/router`: `export * as core from '<router core dir>'`, or `export const core = null`.
  - `virtual:conciv-tanstack-devtools/query`: the query core the same way, plus
    `export {onlineManager} from '@tanstack/react-query'` only when the core is there (R1-4).
  - A failed resolution is a `null` export, never a thrown load.
- The plugin's own rpc (`src/rpc.ts`): a procedure answering `{router: boolean, query: boolean}`, true only when the
  bundler status is `connected` and the function above returns an entry. It waits for a defined status as `buildErrors`
  does (`tools.ts:62-68`, `bundlerWaitMs`); it never answers from `undefined`.

### 4. Browser part: the panels

- **Router:** read `window.__TSR_ROUTER__` through the plugin's existing router guard.
- **Query client:** one `createMemo(() => findQueryClient(tree))` over the reactive `rootFibers()`, created once in
  setup, never inside `list` (R2-8). Export `findQueryClient` within the plugin.
- **Rpc answer:** a `createResource` over the rpc, read once per engine connection. Installing a devtools package needs
  a page reload to show its tab; the README says so.
- **Tabs:** one cached `pinned: true` tab object per devtool. `list` returns it when the object is found and the rpc
  answer says yes; otherwise `[]`.
- **On open** (R2-2): the panel searches again (`findQueryClient` once, `__TSR_ROUTER__` read again), so an HMR-swapped
  client or router is never shown dead. Then it imports its module, validates it with zod (the core is a function;
  `onlineManager` an object with `subscribe` and `isOnline` functions), constructs the core as the React wrapper does,
  with `shadowDOMTarget` set to the element's shadow root, and mounts it. Mount and unmount in one Solid owner, exactly
  once.
- **Router state:** subscribe to the router's store as `useRouterState` does
  (`router.stores.__store.subscribe(() => core.setRouterState(router.state))`, unsubscribe on cleanup). Check that
  `stores.__store` exists at the floor.
- **Narrow message:** the panel is a size container. Below `@lg` it shows "The devtools need more room. Drag the pane's
  edge to widen it."; above it, the devtools. UnoCSS classes only.
- **README:** the late-provider limit and the reload after install.

### 5. Tests in `packages/plugins/tanstack`

Read AGENTS.md "Testing" in full first. Write the tests; do not run them (the orchestrator does).

- `vite.config.ts`: a small Vite plugin that runs the plugin's pure hooks from task 3 (imported from `src` by relative
  path) so vitest's dev server serves both modules. It also counts requests for them in a `configureServer` middleware
  (requests, not `load` calls; Vite caches `load`) and serves that count at a plain HTTP path the test `fetch`es (R2-5).
  This is test config, not product code. If it needs a new export from any package, stop and report.
- e2e, browser mode, after `packages/react/test/e2e/react.e2e.test.ts`. Render with the fake engine and answer the
  plugin's rpc through `plugins: {tanstack: {<procedure>: () => ({router: true, query: true})}}` (R3-B2): a
  `createEngine` engine has no bundler bridge, so its answer is false. Order inside the file (R3-B3): the "page with
  neither" case and the "0 requests" check come first, before any router is constructed, because
  `window.__TSR_ROUTER__` is never cleared once set.
  - First: a page with neither lists neither tab, and the request count is 0.
  - Then the plugin starts first and a real React app mounts with a real `createRouter` and a real `QueryClient`
    (`import()` `react-dom/client` after the plugin starts); before any tab opens the request count is still 0.
  - Both tabs list, open, and show the app's routes and cached queries (this also proves the query module resolves
    through Vite's conditions, R2-7).
  - Add `@internal/test-utils` to the tanstack package's `devDependencies` (`createFakeEngine`), as test-runner does.
- The rpc answer: an `it` case with `createEngine`, folded into `test/it/tools.it.test.ts` if it fits. It has no
  bundler bridge, so it asserts `{router: false, query: false}` (R3-B2).
- Test budget: tanstack is 6 of 6, page 28 of 32. Follow AGENTS.md's four-step account before raising either.

### 6. Manual check (required; screenshots in the report folder)

- Use a throwaway Vite + React app under `.scratch` that does NOT render its own devtools, with TanStack Router and a
  `QueryClient`, and the conciv Vite plugin with the tanstack plugin (R1-6, R1-10). Do not commit it.
- Headless Playwright. Check and screenshot:
  - the Router tab open;
  - the Query tab open;
  - the narrow message at a pane under 512px;
  - no full page reload on the first open;
  - a clean console.
- If Vite reloads the page, stop and report (spec open question 1).

## Gates

The builder runs only these, before every commit:

- `TURBO_CONCURRENCY=70% turbo run typecheck --filter=@conciv/plugin-tanstack --filter=@conciv/plugin-page`
- `pnpm --filter @conciv/plugin-tanstack build` and `pnpm --filter @conciv/plugin-page build`
- `pnpm lint` and `pnpm format`
- `pnpm exec fallow audit --format json --quiet --explain --gate-marker agent`; fix anything introduced
- a changeset naming `@conciv/plugin-tanstack` and `@conciv/plugin-page`

The builder runs no tests. The orchestrator runs the tests, the perf project and the changeset check.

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
