# TanStack devtools panel: implementation plan

Spec: `docs/specs/tanstack-devtools-panel.md` (read it first; every decision there is Omri's and is not reopened here).
Prior art: branch `spike/tanstack-devtools-panel` (449fe039bb). It proves the route for Router. Its code is a sketch:
read it, do not copy it (it registers `onCleanup` outside a Solid root, always lists the tab, and uses a raw `let`).

## Pending Omri (spec open questions)

- Narrow threshold: proposed `@md`. Version floor: proposed the catalog pins. The executor does not start until both are
  answered; the answers replace "proposed" here.

## Scope

Only `packages/plugins/tanstack` changes, plus its `package.json` and the catalog entry for the new devDependency. No
file in any core package (`frontend-plugin-api`, `backend-plugin-api`, `frontend-defaults`, `backend-defaults`,
`unplugin`, `protocol`) changes. If a task seems to need one, stop and report: that is a question for Omri, not a fix.

## Facts the plan rests on (verified 2026-12-02/03)

- Plugins add host-bundler hooks with `ctx.bundler.transform((editor) => editor.add({resolveId, load}))`
  (`packages/backend-plugin-api/src/effect/bundler.ts`; used by `packages/plugins/design/src/design.ts:127`). Under Vite
  they run in the host's dev server (`packages/unplugin/src/unplugin.ts:181`).
- A Vite dev server serves a `\0`-prefixed virtual id at `/@id/__x00__<id>`.
- `@tanstack/router-devtools-core` and `@tanstack/query-devtools` bundle their own Solid; their only bare imports are
  their framework core (`@tanstack/router-core` / `@tanstack/query-core`), `goober` and `clsx`. Under strict pnpm they
  are not resolvable from the host root; resolve the React wrapper from the host root, then the core from the wrapper
  (`createRequire(wrapperFile).resolve(...)`).
- Router core: `new TanStackRouterDevtoolsPanelCore({router, routerState, shadowDOMTarget, style})`, then `mount(el)`,
  `setRouterState(state)`, `unmount()`. Feed state as `@tanstack/react-router-devtools`'s `TanStackRouterDevtoolsPanel`
  does. Read the installed source; do not trust this summary for option names.
- Query core: read `@tanstack/query-devtools`'s exported panel class and how `@tanstack/react-query-devtools`'s
  `ReactQueryDevtoolsPanel` constructs it (`client`, `queryFlavor`, `version`, `onlineManager`, `shadowDOMTarget`). Use the
  same arguments. `onlineManager` must be the host's: export it from the virtual module, resolved from
  `@tanstack/react-query`'s `@tanstack/query-core`.
- The plugin already finds the router and the query client in the page's React fibers (`findInFibers`,
  `routerFromFiber` in `src/router-adapter.ts`, `findQueryClient` in `src/query-adapter.ts`). Reuse those; do not write a
  second walk.
- Panels: `ctx.add(Panel, {id, region: 'pane', list, render})` (`packages/frontend-plugin-api/src/registries.ts:429`;
  example `packages/plugins/test-runner/src/plugin-experimental.tsx:357`). `list` returning `[]` hides the tab.

## Tasks

### 1. The virtual module (engine part)

- New module in `src/` for the host-bundler hooks, registered from `src/tanstack.ts` inside the plugin's `effect`.
- `resolveId` answers only `virtual:conciv-tanstack-devtools`. `load` answers only its `\0` id, and emits:
  - `router`: the router core namespace, or `null` when `@tanstack/react-router-devtools` is not installed.
  - `query`: the query core namespace and the host's `onlineManager`, or `null` when `@tanstack/react-query-devtools`
    (or `@tanstack/react-query`) is not installed.
- Resolution goes from `ctx.location.directory`. Each failed resolution is a `null` export, never a thrown load (a
  thrown load breaks the host's dev server for that request).
- Import the core's ESM entry as its `package.json` `exports` names it (`import` condition), not a hard-coded
  `dist/esm/index.js`.

### 2. The panels (browser part)

- One `Panel` per devtool: `router-devtools` ("Router") and `query-devtools` ("Query"), in `src/plugin-experimental.tsx`
  or a module it imports.
- `list` returns the tab only when (a) the fiber walk finds the router / query client and (b) the virtual module has
  loaded with a non-null export for it. A non-Vite host (the module URL fails to load) lists neither tab. Use
  `createResource` (or another allowed primitive) for the module load; no raw `createSignal`/`createEffect`.
- The fiber walk is re-run when the page's React tree changes, so HMR replacing the router or client is picked up.
  Use the `Live<ReactTree>` the plugin already receives (`ctx.use(ReactTree)`) and its `generation`.
- `render` mounts the core into an element in the panel, with `shadowDOMTarget` set to the element's shadow root, and
  unmounts on cleanup. Mount and cleanup live in one Solid owner (a ref plus `onMount`/`onCleanup` in the component,
  or `@solid-primitives` lifecycle helpers): the spike's "cleanups created outside a createRoot" warning must not appear.
- Router state follows the router as the React wrapper feeds it. Unsubscribe on cleanup.
- Narrow pane: the panel is a size container; below the `@md` container variant it shows "The devtools need more room.
  Drag the pane's edge to widen it." and above it the devtools. UnoCSS classes only, from the preset; no width read in
  code, no new CSS file.
- The import URL is built from `location.origin` and `/@id/__x00__virtual:conciv-tanstack-devtools`, imported with
  `/* @vite-ignore */`. Validate the loaded module with zod before use (it is untrusted input).

### 3. Package manifest

- `peerDependencies`: add `@tanstack/react-router-devtools` and `@tanstack/react-query-devtools`, both marked optional in
  `peerDependenciesMeta`. Floor: the versions the catalog pins today (`@tanstack/react-router-devtools` from
  `pnpm-workspace.yaml`; add `@tanstack/react-query-devtools` to the catalog at its current latest, matching
  `@tanstack/react-query` 5.107.x).
- `devDependencies`: both, `catalog:`, for the tests.
- `description`: mention the devtools panels.

### 4. Tests

Read AGENTS.md "Testing" in full first. Folder rules, no mocks, no sleeps, no CSS reads, roles and text only.

- `test/it` (node): start a real Vite dev server over a fixture project in `test/fixtures` with the conciv Vite plugin
  and `@conciv/plugin-tanstack` (see how other packages start a real dev server in their `it` tests before writing
  one), request `/@id/__x00__virtual:conciv-tanstack-devtools`, and assert it exports the router and query cores from
  the host's install. A second case: a fixture without the devtools wrappers exports `null` for both, and the dev server
  still serves it with status 200. If starting the conciv Vite plugin from a plugin's `it` test needs anything that is
  not already exported, stop and report.
- `test/e2e` (browser mode): with `renderTestApp` and a real React app on the page (a real `createRouter` and a real
  `QueryClient`), the Router and Query tabs list when both are present and neither lists when the page has neither. Fold
  into the existing describe in `test/e2e/tanstack.e2e.test.tsx` where it fits. Mounting the real devtools in browser
  mode needs the virtual module, which vitest's own dev server does not serve: if that cannot be reached without
  test-only product code, cover the mounted devtools in the `it` test's module contents plus the manual check in step 5,
  and say so in the report.
- Test budget (`conciv.testBudget` in the package's `package.json`, now 6): follow AGENTS.md's four-step account before
  raising it, and put the account in the report.

### 5. Manual check (required, report with screenshots)

Run `e2e/tanstack-start` under its Playwright config, headless, as the spike did (`spike/tanstack-devtools-panel`,
`e2e/tanstack-start/test/devtools-spike.spec.ts`), with a throwaway spec that is NOT committed. Screenshots of: Router
tab open, Query tab open (add `@tanstack/react-query-devtools` to that host only if it is missing, and say so), the narrow message
at the pane's default width if it shows there, and the console free of the spike's cleanup warning. Save the
screenshots in the report folder.

## Gates (run before every commit, in this order)

- `pnpm exec tsc -p packages/plugins/tanstack/tsconfig.json --noEmit`
- `TURBO_CONCURRENCY=70% turbo run test --filter=@conciv/plugin-tanstack`
- `pnpm lint` and `pnpm format`
- `pnpm exec fallow audit --format json --quiet --explain --gate-marker agent` (fix anything introduced)
- A changeset naming `@conciv/plugin-tanstack` (`pnpm conciv-publish check-changesets --require-coverage --base origin/main`).

## Style (AGENTS.md, HARD)

Functions, not classes (the devtools cores are classes; constructing theirs is fine). No IIFEs. Zero comments. No `any`,
`as`, non-null `!`. No module-level state. No identifier ending in `Of`. No em dashes. es-toolkit for collection work.
oxfmt style. Effect in the engine part as the rest of the plugin.

## Done means

All gates green on the final commit, the report written, the screenshots taken, everything committed locally. Do NOT
push. Do NOT open a PR.
