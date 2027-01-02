---
name: solid-query
description: Use when fetching, caching, polling, or invalidating server data in the widget shell (packages/frontend-defaults), a plugin's browser part, or any Solid widget code, any rpc.* call in a component, a list that refreshes, a dialog that loads data on open, or an existing useMutation that only reads. Covers @tanstack/solid-query + oRPC query utils conventions for this repo.
---

# Solid Query in conciv

## Overview

Server reads are queries, server writes are mutations, and every query key comes from the oRPC utils. The one documented production failure this skill exists to prevent: the connect picker fetched its candidate list with `useMutation` plus a hand-rolled `['attach-readiness', …]` key: result: no cache, a full skeleton on every open, a frozen list rendered as live, and two competing sources for one read.

## Imports

Import every TanStack Query hook, `QueryClient` and `QueryClientProvider` from `@conciv/client/solid` (`packages/client/src/solid/query.ts`), and build query utils with `makeQueryUtils` over the engine client, or `makeRouterUtils` over any other oRPC client router, from `@conciv/client` (`packages/client/src/promise/query-utils.ts`, framework-free), never from `@tanstack/solid-query`, `@tanstack/query-core` or `@orpc/tanstack-query` (a lint error from the `no-restricted-imports` rule in the repo-root `.oxlintrc.json`). `@conciv/client/solid` bundles the single patched copy (TanStack/query#11230) that the widget and every plugin share; one `tsdown` build holds every flavour entry, so `./solid` and `.` share one `query-core`.

## The two rules that are never negotiated

1. **Reads = `useQuery`. Writes = `useMutation`.** "I only need it once when the dialog opens" is a read. "It returns data I then display" is a read. A mutation that calls a list/get procedure is wrong in review, no exceptions.
2. **Keys come from `useRpc().utils.<router>.<procedure>.queryOptions({input})`** (`makeRouterUtils` wraps oRPC's `createTanstackQueryUtils`, `packages/client/src/promise/query-utils.ts`). Never write a key array by hand; hand-rolled keys silently miss every invalidation.

## Canonical call sites (copy these)

Components read the query utils with `useRpc().utils` (`packages/frontend-defaults/src/app/engine-provider.tsx`). From `packages/frontend-defaults/src/pane/chat-pane.tsx:470`:

```ts
const markers = useQuery(() => utils.markers.list.queryOptions({input: {sessionId}}))
```

A query `enabled` only while `connected()`, from `packages/frontend-defaults/src/pane/chat-pane.tsx:799`:

```ts
const registryCatalog = useQuery(() => ({...utils.registry.catalog.queryOptions(), enabled: connected()}))
```

From `packages/frontend-defaults/src/routes/panel._authed.$sessionId.tsx:13-18` (a prefetch in a route's `beforeLoad`; code that cannot call hooks reads `context.conciv`):

```ts
const resolved = await context.conciv.queryClient.ensureQueryData({
  ...context.conciv.rpc.utils.sessions.resolve.queryOptions({input: {id: params.sessionId}}),
  networkMode: 'always',
  retry: false,
})
```

A live read is a query too: `useQuery(() => utils.meta.harnesses.liveOptions())`
(`packages/frontend-defaults/src/data/harness-meta.ts:27`).

## Solid-specific mechanics (from @tanstack/solid-query source)

- `useQuery` takes a FUNCTION returning options; it is wrapped in `createMemo` (`useQuery.ts`). Reactivity comes from reading signals INSIDE that function (`enabled: open()`, input from a signal). A plain object argument is a type error; reading signals outside the function loses reactivity.
- The result is a Solid store updated via `reconcile` (`useBaseQuery.ts`). Access fields in JSX (`list.data`, `list.isPending`) for fine-grained updates. NEVER destructure the result: destructuring snapshots it dead.
- This app's `QueryClient` defaults every query to `staleTime: Infinity` and `refetchOnWindowFocus: 'always'` (`packages/frontend-defaults/src/app/query-provider.tsx:10-11`). Data changes only three ways: a server push (`liveOptions`), an invalidation at the action of ours that changed it, or a window refocus. Never add a per-query `staleTime` to make data refresh; invalidate it where we change it, or poll with `refetchInterval` where the server changes it with no push. An explicit `refetchOnWindowFocus: true` turns the refocus refetch OFF under an infinite staleTime; use `'always'` or leave the default.

## State vocabulary (drives the UI async matrix)

| Signal                                   | Meaning                       | UI cell                                   |
| ---------------------------------------- | ----------------------------- | ----------------------------------------- |
| `isLoading` (= isPending AND isFetching) | first load ever               | skeleton                                  |
| `isFetching && data`                     | background refresh            | subtle indicator, NEVER a skeleton        |
| `isError && !data`                       | failed, nothing cached        | error cell + retry                        |
| `isError && data`                        | refetch failed over good data | stale banner; freeze liveness affordances |
| `dataUpdatedAt`                          | freshness                     | "Checked Ns ago" honesty copy             |

For enabled-gated queries use `isLoading`, never bare `isPending`: a disabled query is pending forever, so an `isPending` skeleton flashes on every open even with cached data (in-repo precedent: `packages/frontend-defaults/src/composer/session-selector.tsx:422`).

Polling: `refetchInterval` accepts a function or `false`: gate it on visibility/step signals (`open() ? 4_000 : false`); add `refetchIntervalInBackground: false`.

## Invalidation

A session mutation's cache follow-up is already a mutation default in the sessions provider (`queryClient.setMutationDefaults(utils.sessions.<procedure>.mutationKey(), {onSettled})`, `packages/frontend-defaults/src/app/sessions-provider.tsx`); never set `onSettled` on a session mutation, it would replace that default. Outside a mutation, use `useSessions().refresh(sessionId)` when one session changed and `useSessions().refresh()` only to refresh them all. Other mutations invalidate with `queryClient.invalidateQueries({queryKey: utils.<x>.<y>.key()})` in `onSuccess`. If you wrote a mutation and invalidated nothing, say why in the diff or it is a review finding.

## Red flags: stop and fix

- `useMutation` whose procedure name reads like list/get/candidates/meta
- A key written as an array literal
- Destructured query result (`const {data} = useQuery(...)`)
- Options passed as an object, or signals read outside the options function
- Skeleton shown when cached data exists (`isPending` vs `isFetching` confused)
- A second query/mutation for data another call site already fetches: one read, one source
