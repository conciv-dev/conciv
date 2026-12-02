# TanStack devtools in the pane

Status: draft for Omri's approval. Prior art: spike branch `spike/tanstack-devtools-panel` (449fe039bb), never merged.

## Problem

A TanStack app's own devtools (Router, Query) float over the host page, apart from conciv. With the tanstack plugin on, the
user should get them as tabs in conciv's pane, against the app's live router and query client.

## Decisions (Omri, 2026-12-02)

- The devtools are the host's own copy, never bundled into conciv. They are optional peer dependencies of
  `@conciv/plugin-tanstack`: `@tanstack/react-router-devtools` and `@tanstack/react-query-devtools`.
- Vite hosts only, for now. Everything lives in `@conciv/plugin-tanstack`, through the plugin API as it is today: no new
  core or plugin API.
- A tab shows only when the page has what it inspects (a router, a query client) and the host has its devtools package.
  Otherwise the tab is hidden.
- When the pane is too narrow for the devtools, the panel says so and tells the user how to widen it by hand: "The
  devtools need more room. Drag the pane's edge to widen it." No button: widening from a plugin would need a new
  `Layout` method, which is core API (parked).

## How it works (proven by the spike for Router)

1. **The devtools cores.** `@tanstack/router-devtools-core` and `@tanstack/query-devtools` are framework-agnostic: they bundle their own
   Solid and expose a class with `mount(element)` / `unmount()` and a `shadowDOMTarget` option. The React packages are
   thin wrappers around them. Under strict pnpm the cores are transitive and not resolvable from the host root; they resolve from the wrapper's
   directory (`createRequire(wrapperPath).resolve(core)`).
2. **Host side (engine part).** The plugin registers `resolveId` and `load` through `ctx.bundler.transform` (as
   plugin-design does) for one virtual module, `virtual:conciv-tanstack-devtools`. Its `load` resolves each core through
   its wrapper from `ctx.location.directory` and emits `export * as router from '<core entry>'` (and `query`), or `null`
   for a wrapper that is not installed. The host's Vite serves it with the host's own dep resolution, so the core imports
   the host's `@tanstack/router-core` / `@tanstack/query-core`.
3. **Widget side (browser part).** The panel imports the module from the host origin at Vite's virtual-module URL
   (`/@id/__x00__virtual:conciv-tanstack-devtools`), only when the tab opens. It finds the router and the query client
   with the fiber walk the plugin already uses (`findRouter`, `findQueryClient`), constructs the core with
   `shadowDOMTarget` set to the widget's shadow root, and mounts it in the panel. Router state follows
   `router.subscribe('onResolved')`; the query core subscribes to the client itself.
4. **Query extras.** The query core also takes `onlineManager`, `queryFlavor` and `version`. `onlineManager` comes from the
   host's `@tanstack/query-core`, exported by the same virtual module (resolved through `@tanstack/react-query`), so the
   offline toggle drives the app's own instance.
5. **Narrow pane.** The panel is a size container; the message shows below a named container variant (`@md`, the
   preset's breakpoint) and the devtools above it, in UnoCSS classes alone. No width is measured in code. The pane
   already has its own resize handle ("Resize chat width", `packages/frontend-defaults/src/shell/panel-edges.tsx`), on
   the side away from its anchor, so the message names "the pane's edge" rather than a side.
6. **Which tabs list.** A tab lists when the fiber walk finds its object and the virtual module exports its core. A
   non-Vite host never answers the module URL, so no tab lists there. The panel re-walks the fibers when the page's
   React tree changes (HMR swaps the client).

## Out of scope

- Webpack, rspack, Next.js, turbopack hosts. They need the import inside the host's bundle graph, which needs a new
  plugin API. Parked.
- TanStack Devtools' multi-plugin shell (`@tanstack/devtools`). One core per tab instead.
- Start-specific devtools. Server-fn traces, build errors and the route manifest stay as agent tools.
- A host that also renders its own floating devtools keeps them; both views read the same router and client.

## Testing

In `packages/plugins/tanstack/test/e2e` (browser mode), against a page with a real router and query client: the Router
and Query tabs list, open, and show the app's routes and cached queries; a page with no router or client lists neither
tab. The Vite virtual module itself is proven once in the e2e host app `e2e/tanstack-start`, which already runs the
plugin under a real Vite.

## Open questions

1. **Narrow threshold.** Which named container variant the message switches at. The spike was cramped at about
   500px.
2. **Version floor.** The lowest wrapper versions the optional peers allow (the spike ran router-devtools-core 1.168.2).
