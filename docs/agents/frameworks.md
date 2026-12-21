# Frameworks: TanStack Router, Solid and Ark

Plugin rules are in `packages/plugins/AGENTS.md`; harness rules in `packages/harness/AGENTS.md`.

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
- The panel's commands run one at a time: `lib/panel.ts` keeps a tail promise and every verb chains onto it,
  and `@conciv/protocol`'s panel proxy chains the host's commands the same way. Nothing outside that file
  calls `openPanel`/`closePanel`, the unqueued pair — the shell calls `usePanel().verbs.*`, which the
  `conciv/no-loose-panel-command` lint rule keeps as the only way in.
- A session mutation's cache follow-up is a mutation default in the sessions provider
  (`frontend-defaults/src/app/sessions-provider.tsx`) and owns `onSettled`; call sites never set `onSettled` on it.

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
