# Pending timing: no loader flash anywhere

## Why

A loader that appears for a few frames and vanishes is a flash: on open, the recorder shows "Loading recording…" briefly and then jumps to its content. The router already has the rule for route changes (`defaultPendingMs: 300`, `defaultPendingMinMs: 500`, `packages/frontend-defaults/src/router.tsx`): show nothing for the first 300ms, and once a loader is shown, keep it at least 500ms. Everything else (queries, mutations, plugin loading) has no rule.

The rule applies at the promise, where every async operation already passes, plus one CSS delay in the UI. It does not live per surface.

## The rule

- **One constant**, `PENDING = {ms: 300, minMs: 500}`, exported from `@conciv/types`. That is a leaf package; `@conciv/client` already depends on it, and the kit gains a dependency on it. The router config, `pending()` and the kit's CSS delay all read it.
- **`pending(work: Promise<T>, timing = PENDING): Promise<T>`** in `@conciv/types`:
  - if `work` settles within `ms`, it settles at once with the same value or error;
  - otherwise it settles no earlier than `ms + minMs` after the call (800ms), with the same value or error.
  - A fast operation is never slower, and a loader that became visible at 300ms stays until at least 800ms.
  - The timing uses TanStack Pacer, which we already ship, or one awaited delay. No timers are kept in components.
- **The UI half is CSS.** The kit `Loader`, and a kit `Button` while `busy`, start hidden (`visibility: hidden`, so neither eyes nor screen readers get them) and turn visible after `PENDING.ms` through an `animation-delay` keyframe. A loader still in the DOM at 300ms shows, and `pending()` keeps it there until 800ms. One that leaves earlier was never seen. The delay comes from the constant through a CSS variable the kit sets, not a second number in a stylesheet.
- **A loader the router mounts is `immediate`.** The router already waits `PENDING.ms` before it mounts its `pendingComponent`, so that Loader passes `immediate` (`Loader.Root`'s opt-out, default false) and leaves out the CSS delay: it shows at 300ms and the router holds it until 800ms, 500ms visible, instead of stacking a second 300ms on top.

## Where it applies (each once, generically)

| Where                                                                                           | How                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every query made through `@conciv/client`'s query utils (`makeQueryUtils`, `client.ts:49`)      | The utils' `queryOptions` wrap the `queryFn` in `pending()`, only for a query's first load (no cached data for its key). A refetch of data already on screen is left alone, so live data is never delayed. |
| Every mutation through the same utils                                                           | `mutationOptions` wrap the `mutationFn` in `pending()`, so a Save button's busy state cannot blink.                                                                                                        |
| Plugin loading (`packages/frontend-app-api/src/plugin/bundle-source.ts`, behind `PluginLoader`) | The bundle load is wrapped in `pending()`.                                                                                                                                                                 |
| The router                                                                                      | `defaultPendingMs: PENDING.ms`, `defaultPendingMinMs: PENDING.minMs`.                                                                                                                                      |
| Anything that loads outside the utils (Insights' collection loaders, a plugin's own fetch)      | Calls `pending()` itself. It is exported from `@conciv/types`, and plugins re-export it from `@conciv/frontend-plugin-api`.                                                                                |

Surfaces wait on data by reading it inside a Suspense boundary: Solid Query's `useQuery` suspends on a first-load read of `.data`. A hand-rolled `isPending ? <Loading/> : …` branch is replaced by that read. The recorder is the first: its loading states become a Suspense boundary whose fallback is its `Empty` with the Loader.

## How it is proven

- **`pending()`:** a unit test with fake timers checks four cases. A 100ms result resolves at 100ms. A 350ms result resolves at 800ms. A 2s result resolves at 2s. A rejection keeps the same timing.
- **Utils:** the client's existing tests check that a first load is wrapped and a refetch is not.
- **UI:** the kit's agent or e2e journey checks that a Loader in the DOM is not visible before 300ms and is visible after.
- **Budget:** these fold into existing describes; anything new is accounted for under the budget rules.
