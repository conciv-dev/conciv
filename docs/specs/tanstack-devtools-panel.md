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
  changes is that it is Solid-tracked: when the set of roots changes (a root mounts or unmounts), every computation that
  read it runs again. The page plugin owns that state and updates it from the React commit hook it already installs
  (`subscribeCommits`, `packages/plugins/page/src/react.ts:498`), and only when the set of roots differs from the last
  one, not on every commit. The contract's documentation (`packages/frontend-plugin-api/src/page.ts`) says it is
  reactive. Nothing else in the contract changes.

### 2. Knowing the devtools are there, before loading anything

The plugin's engine part answers, through the plugin's own rpc (`src/rpc.ts`, no core contract), whether a Vite dev
server is attached (the `bundler.status` event the plugin already follows; today only Vite has a bundler bridge,
`packages/unplugin/src/core/vite-bridge.ts`) and which devtools wrappers the host has installed (resolved in node from
the project directory). A tab lists when its object is found on the page and that answer says yes. A non-Vite host, or a
host without the wrapper, never lists the tab and never requests the module.

If a second bundler gets a bridge one day, "attached" no longer means Vite, and this check must name Vite.

### 3. Loading the host's devtools (proven by the spike for Router)

- The engine part registers `resolveId` and `load` through `ctx.bundler.transform` (as plugin-design does) for one
  virtual module, `virtual:conciv-tanstack-devtools`, which the host's Vite serves at
  `/@id/__x00__virtual:conciv-tanstack-devtools`.
- It exports the router devtools core (`@tanstack/router-devtools-core`, resolved through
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

- **On every React commit:** only the page plugin's existing commit hook, plus one comparison of the current roots with
  the last ones (one or two roots on a normal page). No fiber walk, no allocation that grows with the tree.
- **When a root mounts or unmounts** (page load, a portal root, rare): one fiber walk per tanstack reader, capped as the
  walk is today (`MAX_FIBER_NODES`).
- **Before a tab is opened:** nothing. No devtools module is requested, downloaded or evaluated, and no subscription to
  the router or the query client exists.
- **While a tab is open:** the devtools core runs and follows the router or client, as it would in the host's own
  floating devtools. When the tab closes or the panel goes, it unmounts and unsubscribes.

Gated by tests, not by review:

- A perf test in `packages/plugins/page` (`test/e2e/*.perf.e2e.test.tsx`, run by the calm perf gate, not `pnpm test`):
  a React app commits many times with the same roots; the reactive `rootFibers()` adds no fiber walk and its added cost
  per commit stays under a budget measured against the same app without a reader (budget proposed: within noise, 0.05ms
  median per commit; Omri to confirm).
- In the tanstack e2e: until a tab opens, no request for the virtual module is made (checked on the network, not by
  reading code).

## Out of scope

- Webpack, rspack, Next.js, turbopack hosts.
- TanStack Devtools' multi-plugin shell (`@tanstack/devtools`).
- Start-specific devtools. Server-fn traces, build errors and the route manifest stay as agent tools.
- A host that also renders its own floating devtools keeps them; both views read the same router and client.

## Testing

- `packages/plugins/page`: `rootFibers()` re-runs a reader when a React root mounts and when it unmounts, and not on a
  commit that keeps the same roots.
- `packages/plugins/tanstack` `test/e2e` (browser mode): a real React app with a real router and `QueryClient` mounts
  after the plugin starts; both tabs list, open, and show the app's routes and cached queries. A page with neither lists
  neither tab and requests nothing. The package's `vite.config.ts` serves the virtual module to vitest's dev server by
  running the plugin's own hooks.
- A manual headless check on a Vite host that does not render its own devtools, watching for a full page reload from
  Vite's dependency optimizer on the first open.

## Open questions

1. **Version floor** of the optional peers. Proposed: the catalog's `@tanstack/react-router-devtools` pin, and
   `@tanstack/react-query-devtools` 5.107.1, matching the catalog's `@tanstack/react-query`.
2. **Query panel's close control.** The query core takes an `onClose` and draws a close button. Proposed: pass none, so
   no close button shows.
3. **Perf budget:** the per-commit budget for the reactive `rootFibers()` (proposed above).
4. **Optimizer reload.** If the manual check sees Vite reload the page on the first open, avoiding it needs a Vite
   `config` hook (`optimizeDeps.include`), which plugin bundler hooks do not offer: a core API question, raised then.
