# @conciv/plugin-tanstack

The conciv TanStack plugin, engine part. It reads the dev server's build errors, the app's route manifest from
`src/routeTree.gen.ts` and recent server-function calls, and gives the agent three code-mode tools and one skill.

```ts
plugins: ['@conciv/plugin-tanstack']
```

Option: `bundlerWaitMs` (default `10000`), how long `build_errors` waits for the engine to say whether a dev server is
attached before it fails with `BUNDLER_UNAVAILABLE`: `plugins: [['@conciv/plugin-tanstack', {bundlerWaitMs: 5000}]]`. A
value that is not a positive integer fails the plugin's activation with `Tanstack.InvalidOptions`.

- Tools: `external_tanstack_build_errors()`, `external_tanstack_route_manifest()`,
  `external_tanstack_server_fn_trace({count?})`. Failures carry `metadata.code`: `BUNDLER_UNAVAILABLE` when the engine
  has no bundler bridge, `MANIFEST_UNREADABLE` when the generated route tree cannot be read.
- Skill: `tanstack`, how to use the tools.
- From a terminal, on the running engine:
  - `conciv plugin call experimental.tanstack buildErrors` prints the same build errors; without a
    bundler bridge it prints the `bundler bridge unavailable` failure.
  - `conciv plugin call experimental.tanstack routeManifest` prints every route; when the generated
    route tree cannot be read it prints why.
  - `conciv plugin call experimental.tanstack serverFnTrace --data '{}'` prints the recent server-function calls and
    every server function seen; `--data '{"count":5}'` keeps the latest five calls.
- `./rpc`: the schemas `FrameworkInfo`, `RouterCurrent`, `RouteNode`, `CacheEntry` and `AppError`, and `Definition`,
  the RPC `experimental.tanstack` other plugins call.
- `plugin-experimental.tsx`: besides the page operations and the inspector chip, it adds the thread card for each
  TanStack tool, drawn only through `ctx.ui` (conciv's own members read with `OpaqueUi.toInternal`); it imports no kit.

## Devtools in the pane

On a Vite host, the plugin shows the app's own TanStack devtools as tabs in conciv's pane, against the app's live
router and query client. Nothing is set up in the app's code.

- The router and the query client are found by walking React's fibers from the page plugin's `rootFibers()` again on
  every React commit (`commits()`), so providers a root renders after a loading screen are found too: the `router`
  prop of a `RouterProvider`, the `client` prop of a `QueryClientProvider`.
- A tab lists only when the page has what it inspects and the project has the devtools package: `Router` with a
  router found and `@tanstack/react-router-devtools` installed, `Query` with a query client found and
  `@tanstack/react-query-devtools` installed. Both packages are optional peer dependencies; the devtools are the
  host's own copy, never bundled into conciv. Without them, or on a host other than Vite, the tab is hidden and nothing
  is requested.
- Installed means the host's dev server resolves the package (`ctx.bundler.resolve`). The `devtools` rpc answers
  `{router, query, base}`, and `conciv plugin call experimental.tanstack devtools` prints it while a dev server is
  attached.
- Each tab renders TanStack's own `TanStackRouterDevtoolsPanel` or `ReactQueryDevtoolsPanel` with the host's React
  (`createRoot` from the host's `react-dom`). They come from `virtual:conciv-tanstack-devtools/router` and
  `virtual:conciv-tanstack-devtools/query`, which the engine part serves through the host's Vite, at a URL under the
  host's `base`.
- Nothing loads until a tab opens. A router or client swapped by HMR is shown live; closing the tab unmounts the
  devtools.
- A `QueryClientProvider` that first renders later inside an already rendered root (inside a lazy route) is not seen
  until a root mounts or the page reloads; put the provider at the root, as TanStack apps do.
- Installing a devtools package needs a page reload to show its tab.
- Known limit: a host that has a devtools package installed but never imports it sees one page reload the first time
  its tab opens, because its dev server pre-bundles the package then. A host that imports its devtools does not.
- Below 32rem the panel asks for more room: drag the pane's edge to widen it.
