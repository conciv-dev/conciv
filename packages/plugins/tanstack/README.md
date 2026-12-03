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

- A tab lists only when the page has what it inspects and the project has the devtools package: `Router` with a
  router on the page (`window.__TSR_ROUTER__`) and `@tanstack/react-router-devtools` installed, `Query` with a
  `QueryClientProvider` rendered and `@tanstack/react-query-devtools` installed. Both packages are optional peer
  dependencies; the devtools are the host's own copy, never bundled into conciv. Without them, or on a host other
  than Vite, the tab is hidden and nothing is requested.
- The engine part serves `virtual:conciv-tanstack-devtools/router` and `virtual:conciv-tanstack-devtools/query`
  through the host's Vite, and `conciv plugin call experimental.tanstack devtools` prints which of the two the
  project has while a dev server is attached.
- Nothing loads until a tab opens. Opening a tab searches the page again, so a router or client swapped by HMR is
  shown live; closing it unmounts the devtools.
- The query client is found at the React roots. A `QueryClientProvider` that first renders later inside an already
  rendered root (inside a lazy route) is not seen until a root mounts or the page reloads; put the provider at the
  root, as TanStack apps do.
- Installing a devtools package needs a page reload to show its tab.
- Below 32rem the panel asks for more room: drag the pane's edge to widen it.
