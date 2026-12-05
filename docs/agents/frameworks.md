# Frameworks, plugins and harnesses

## TanStack Router

- Before any router work: `pnpm dlx @tanstack/intent@latest load @tanstack/router-core#<skill>`
  (`router-core/search-params` for params, `router-core/code-splitting` for `getRouteApi`).
- Files under `src/routes/` use route-scoped APIs only: `Route.useSearch()`, `Route.useNavigate()`,
  `Route.useParams()`, `Route.useLoaderData()`, or `getRouteApi('/path')` in a split component. Bare
  `useSearch`/`useNavigate`/`useParams`/`useLoaderData` imports there are a lint error.
- Shared cross-route components read params with `useSearch({strict: false})`. Never mine
  `useRouterState().matches` and never hand-parse `window.location`: ask the router
  (`router.matchRoutes`).
- Declare a search param on the shallowest route whose layout reads it; inheritance is
  downward-only. Children contribute their own defaults through `search.middlewares`, and masked
  defaults are stripped with `stripSearchParams`.
- `validateSearch` must never throw: every zod field carries `.default()` or `.optional()` AND
  `.catch()` (zod v4, plain `.catch()`, no `zodValidator` adapter, no `fallback()`). Search schemas
  live in files named `*-schemas.ts` with `const <name>SearchSchema`, which is what the
  `conciv/router-idioms` lint rule matches on to check fields across files.

## Solid & Ark landmines

- A zag-backed kit component owns its machine through `useMachine({machine: <zag package>, props, agent?})`
  (`@conciv/ui-kit-system/agent`), builds the api with `<zag package>.connect(service, normalizeProps)` and renders Ark's
  `RootProvider` with it; never Ark's `Root` (it hides the machine) and never zag's `splitProps` (it copies
  values): split with Solid's `splitProps(props, <zag>.props)`. useMachine reads the app's props only in its owner, never
  in a handler.
- zag gates a listbox item's `data-highlighted`/`focused`/`focusVisible` on the listbox itself
  holding DOM focus (`@zag-js/listbox` `listbox.connect.mjs:47`), and marks `highlighted` deprecated
  in its own source. Under virtual focus (the editor keeps focus, listbox content is not a tab stop)
  they never fire, so highlight styling keys off `highlightedValue` through our own `data-active`
  (`ui-kit-system/src/anchored-listbox.tsx`). That is compensation, not duplicated state: don't
  "consolidate" it onto `data-highlighted`. `highlightedValue` is _not_ focus-gated, which is exactly
  why `aria-activedescendant` works.

## Plugin landmines

- Before a plugin builds plumbing, look for the primitive in the plugin APIs (`frontend-plugin-api/src/host-apis.ts`,
  `backend-plugin-api/src/effect/plugin.ts`); what is there is used, not rebuilt.
- A plugin's saved state (a user's choice, anything that outlives the page) goes through the browser part's
  `ctx.storage.store(key, {schema, initial, scope})`, or `stores` in the definition for keys known up front. A
  `{server}` scope is kept by the engine in its settings, per project, for every browser. Never build it yourself: no
  engine `ctx.storage` plus rpc procedures, change events, revisions or write locks to carry a browser choice.

- Nothing is added to the ui-kit packages (`ui-kit-*`) or to the internal plugin ui (`OpaqueUi.toInternal`,
  `@internal/frontend-app-api`) without the maintainer's specific request. A plugin that misses a part builds it in
  its own package.
- Import CSS with `?inline` and contribute it through `ctx.add(Style, css)`.
- Whiteboard (TanStack DB collections): never write to the db inside a collection subscription,
  effect, or render body: it triggers a re-render storm. Writes go in event handlers only.
- The widget bundle must externalize the shared Ark/Solid deps; a second bundled copy splits the
  Solid/Ark context and plugin popovers render at 0,0. Guarded by the mount-externals build test (`packages/app/test/unit/mount-impl.unit.test.ts`);
  don't weaken it.

## Harness & runner adapters

- A harness is `chatConfig(deps)` returning a published `@tanstack/ai-*` text adapter (+ optional
  `modelOptions`/`prepareMessages`) plus sidecars (`models`, `history`, `tty`, `commands`).
  Turns run through `chat()` with the conciv sandbox middleware; never spawn or
  decode a CLI yourself, and never special-case a CLI in core/widget.
- `HarnessAdapter` is capability-typed (`packages/protocol/src/harness-types.ts`): `transcriptHistory:
  true` ⇒ `history` required; `slashCommands` ≠ `'none'` ⇒ `commands` required, enforced at compile
  time. Add a harness by satisfying the capability contract.
- Harness workdirs are sandbox-virtual: the local-process sandbox root IS the cwd and adapters
  default to `/workspace`. Never pass a host-absolute cwd into an adapter config: it nests a junk
  `Users/...` tree inside the workspace and runs the CLI there.
- Test runners follow the same registry/stub pattern.

## Security & safety

- The core dev server binds `127.0.0.1` only. Never commit or log credentials/tokens.
- CLI commands are governed by each CLI's native permission mode (Claude Code runs `permissionMode: 'auto'`
  plus the ask rules `CLAUDE_ASK_RULES` in `packages/harness/src/claude/chat.ts`).
  When a CLI asks, the ask goes to conciv's permission service (`permission.assert`) and waits on the user's card:
  Claude Code through its permission prompt tool on conciv's tool bridge, an ACP CLI (Gemini) through
  `onPermissionRequest`. An ask dies with its run (a stop, or a prompt call the CLI gives up on) and its card goes.
  Codex never asks (`approvalPolicy: 'never'`); opencode's asks do not reach conciv (pending a ruling).
