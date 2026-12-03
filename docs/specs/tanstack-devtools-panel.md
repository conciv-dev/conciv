# TanStack devtools in the pane

Status: draft for Omri's approval. Prior art: spike branch `spike/tanstack-devtools-panel` (449fe039bb proves the Router
route, 48b4b036a3 measures timing), never merged.

## Problem

A TanStack app's own devtools (Router, Query) float over the host page, apart from conciv. With the tanstack plugin on,
the user gets them as tabs in conciv's pane, against the app's live router and query client, with nothing to set up.

## Decisions (Omri, 2026-12-02/03)

- Zero-config: it works with the widget `@conciv/it` injects. Nothing is asked of the app's code (most users never
  render `<ConcivWidget>` themselves).
- The devtools are the host's own copy, never bundled into conciv. They are optional peer dependencies of
  `@conciv/plugin-tanstack`: `@tanstack/react-router-devtools` and `@tanstack/react-query-devtools`.
- Vite hosts only, for now, through the plugin bundler hooks that exist today.
- A tab shows only when the page has what it inspects (a router, a query client) and the host has its devtools package.
  Otherwise the tab is hidden, and nothing is loaded or requested.
- When the pane is narrower than the `@lg` container variant (32rem, 512px), the panel says "The devtools need more room.
  Drag the pane's edge to widen it." No button: widening from a plugin would need a new `Layout` method (parked).
- The page plugin's `ReactTree.rootFibers()` becomes reactive (below). No timer anywhere.
- Tests reach the virtual module through a small Vite plugin in the tanstack package's own `vite.config.ts` (test
  config, not product code).

## Measured (spike 48b4b036a3, `e2e/tanstack-start`, normal load and `?hold=true`)

- The tanstack plugin's browser part starts about 250ms before React's root exists: `rootFibers()` is `[]` at setup and
  holds the root 250ms later. A check made once at setup never finds the query client.
- `window.__TSR_ROUTER__` is already set when the plugin starts. TanStack Router sets it itself in the browser when the
  router is constructed (`@tanstack/router-core` `dist/esm/router.js:641`).
- React commits: 0 while the page is idle, 0 while the user types in the widget (the widget is Solid), 3 per navigation.

## How it works

### 1. Finding what to inspect

- **Router:** `window.__TSR_ROUTER__`, read and checked with the plugin's existing router guard. No fiber walk.
- **Query client:** the plugin's existing fiber walk for `QueryClientProvider`'s `client` (`findQueryClient`), inside a
  `createMemo` over `ReactTree.rootFibers()`.
- **`rootFibers()` becomes reactive.** Its signature and its answer do not change: the roots React has rendered. What
  changes is that it is Solid-tracked: when a root starts or stops being rendered, every computation that read it runs
  again. The page plugin owns that state: the set of React `FiberRoot`s (stable across commits) whose current tree has
  an element and is not dehydrated, the test bippy itself uses. It is updated from the React commit hook the plugin
  already installs (`subscribeCommits`, `packages/plugins/page/src/react.ts:498`): each commit looks only at the
  committed root and writes the state only when that root's membership flips. `rootFibers()` maps the set to each
  root's `current` fiber when it is read. The contract's documentation (`packages/frontend-plugin-api/src/page.ts`)
  says it is reactive. Nothing else in the contract changes.
- **What re-runs the search, and what does not.** A root mounting, hydrating or unmounting re-runs it, which covers the
  measured case (the app hydrates after the plugin starts). Opening a tab always searches again (one walk per open), so
  a client swapped by HMR is never shown dead. A `QueryClientProvider` that first renders later inside an already
  rendered root (inside a lazy route) is not seen until a root changes or the page reloads; TanStack apps put the
  provider at the root, and the README says so. (Decided by Claude under Omri's 2026-12-03 delegation.)

### 2. Knowing the devtools are there, before loading anything

The plugin's engine part answers, through the plugin's own rpc (`src/rpc.ts`, no core contract), whether a Vite dev
server is attached (the `bundler.status` event the plugin already follows; today only Vite has a bundler bridge,
`packages/unplugin/src/core/vite-bridge.ts`) and which devtools wrappers the host has installed (resolved in node from
the project directory). A tab lists when its object is found on the page and that answer says yes. A non-Vite host, or a
host without the wrapper, never lists the tab and never requests the module.

If a second bundler gets a bridge one day, "attached" no longer means Vite, and this check must name Vite.

### 3. Loading the host's devtools (proven by the spike for Router)

- The engine part registers `resolveId` and `load` through `ctx.bundler.transform` (as plugin-design does) for two
  virtual modules, `virtual:conciv-tanstack-devtools/router` and `virtual:conciv-tanstack-devtools/query`, which the
  host's Vite serves at `/@id/__x00__virtual:conciv-tanstack-devtools/router` and `.../query`. Two modules, so a host
  with a router and no react-query loads the router one without error.
- One function decides, per devtool, "the core's entry, or none": the wrapper, then the core through the wrapper, and
  for query also `@tanstack/react-query` from the project. The rpc answer and the module's `load` both call it, so a tab
  lists exactly when its module loads.
- They export the router devtools core (`@tanstack/router-devtools-core`, resolved through
  `@tanstack/react-router-devtools`) and the query devtools core (`@tanstack/query-devtools`, resolved through
  `@tanstack/react-query-devtools`), or `null` for one that is not installed. The cores bundle their own Solid; the
  router core imports the host's `@tanstack/router-core`, the query core bundles its own query-core.
- The query core's `onlineManager` must be the app's instance: the module re-exports it as a bare
  `@tanstack/react-query` import, which Vite resolves through its optimizer to the app's own copy.
- The widget imports the module only when a tab opens.

### 4. The panels

- Each core is constructed as the React wrapper constructs it (`TanStackRouterDevtoolsPanel`,
  `ReactQueryDevtoolsPanel`), with `shadowDOMTarget` set to the widget's shadow root, mounted into the panel, and
  unmounted once when the panel goes.
- Router state follows the router's store, as the React wrapper feeds it.
- The panel is a size container; below `@lg` it shows the narrow message instead of the devtools. UnoCSS classes only.

## Performance

The user's app must not get slower because the plugin is on. What runs, and when:

- **On every React commit:** only the page plugin's existing commit hook, plus a constant-time check of the committed
  root (is it in the set, does it hold a hydrated element). No fiber walk, no allocation.
- **When a root mounts or unmounts** (page load, a portal root, rare): one fiber walk per tanstack reader, capped as the
  walk is today (`MAX_FIBER_NODES`).
- **Before a tab is opened:** nothing. No devtools module is requested, downloaded or evaluated, and no subscription to
  the router or the query client exists.
- **While a tab is open:** the devtools core runs and follows the router or client, as it would in the host's own
  floating devtools. When the tab closes or the panel goes, it unmounts and unsubscribes.

Gated by tests, not by review:

- A perf test in `packages/plugins/page` (`test/e2e/*.perf.e2e.test.tsx`, its own `test:perf` script, not
  `pnpm test`): the same React app renders 2,000 commits with the same roots, once with the page plugin off and once
  with it on; the total with the plugin on stays within a budget of the total with it off. Totals, not per-commit
  times: a per-commit time is below the browsers' timer resolution. The budget is set from the measured numbers and
  recorded in the PR. (Replaces Omri's "0.05ms per commit", which cannot be measured; decided by Claude under his
  2026-12-03 delegation.)
- In the tanstack e2e: until a tab opens, the test dev server has served no request for the modules (counted by the
  test's own Vite plugin, which the test reads over plain HTTP).

## Out of scope

- Webpack, rspack, Next.js, turbopack hosts.
- TanStack Devtools' multi-plugin shell (`@tanstack/devtools`).
- Start-specific devtools. Server-fn traces, build errors and the route manifest stay as agent tools.
- A host that also renders its own floating devtools keeps them; both views read the same router and client.

## Testing

- `packages/plugins/page`: `rootFibers()` re-runs a reader when a React root mounts and when it unmounts, and not on a
  commit that keeps the same roots. The test imports the page plugin before `react-dom` (or loads `react-dom` after the
  plugin starts), so React finds the devtools hook.
- `packages/plugins/tanstack` `test/e2e` (browser mode): a real React app with a real router and `QueryClient` mounts
  after the plugin starts; both tabs list, open, and show the app's routes and cached queries. A page with neither lists
  neither tab and requests nothing. The package's `vite.config.ts` serves the virtual module to vitest's dev server by
  running the plugin's own hooks.
- A manual headless check on a Vite host that does not render its own devtools, watching for a full page reload from
  Vite's dependency optimizer on the first open.

## Open questions

Decided by Omri 2026-12-03 ("I agree to your stuff"): version floors are the catalog's `@tanstack/react-router-devtools`
pin and `@tanstack/react-query-devtools` 5.107.1; the query panel gets no `onClose` (its logo still renders as an inert button labelled "Close Tanstack query devtools").

1. **Optimizer reload.** If the manual check sees Vite reload the page on the first open, avoiding it needs a Vite
   `config` hook (`optimizeDeps.include`), which plugin bundler hooks do not offer: a core API question, raised then.
