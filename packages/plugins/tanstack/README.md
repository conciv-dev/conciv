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

On a host where conciv's bundler plugin runs (Vite, webpack, Rspack; not Next.js, where conciv runs no bundler hooks),
the plugin shows the app's own TanStack devtools as tabs in conciv's pane, against the app's live router and query
client. Nothing is set up in the app's code.

- The router and the query client are found by walking React's fibers with the page plugin's `watch()`, which follows
  them across React commits, so providers a root renders after a loading screen are found too: the `router` prop of a
  `RouterProvider`, the `client` prop of a `QueryClientProvider`.
- A tab lists only when the page has what it inspects and the app imports the devtools package: `Router` with a
  router found and `@tanstack/react-router-devtools` imported, `Query` with a query client found and
  `@tanstack/react-query-devtools` imported. Both packages are optional peer dependencies; the devtools are the
  host's own copy, never bundled into conciv. Without the import, or on Next.js, the tab is hidden.
- The plugin's bundler hooks resolve the app's import of a devtools package to conciv's wrapper module. When the app
  evaluates it, the wrapper announces React's `createElement`, `createRoot` from the host's `react-dom/client` and
  TanStack's `TanStackRouterDevtoolsPanel` or `ReactQueryDevtoolsPanel` on a window event, and answers the widget's
  ask with them again, so either may load first. Each tab renders that panel with the host's React.
- A host that lazy-loads its devtools shows the tab once that chunk loads.
- A router or client swapped by HMR is shown live; closing the tab unmounts the devtools.
- A `QueryClientProvider` that first renders later inside an already rendered root (inside a lazy route) is not seen
  until a root mounts or the page reloads; put the provider at the root, as TanStack apps do.
- Below 32rem the panel asks for more room: drag the pane's edge to widen it.
