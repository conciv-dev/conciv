# minDelay: no loader flash anywhere

## Why

A loader that appears for a few frames and vanishes is a flash: on open, the recorder showed "Loading recording…" briefly and then jumped to its content. The router already has the rule for route changes (`defaultPendingMs: 300`, `defaultPendingMinMs: 500`, `packages/frontend-defaults/src/router.tsx`): show nothing for the first 300ms, and once a loader is shown, keep it at least 500ms. Nothing else (queries, mutations, plugin loading) had the rule.

The rule applies at the promise, where every async operation already passes, plus one CSS delay in the UI. It does not live per surface.

## The rule

- **One constant**, `MIN_DELAY: MinDelayTiming = {ms: 300, minMs: 500}`, in `@conciv/types/min-delay`. That is the leaf package every user already depends on. The file holds only the constant and its type: no function, no test.
- **`minDelay(work: Promise<T>, timing = MIN_DELAY): Promise<T>`** in `@conciv/client`:
  - if `work` settles within `ms`, it settles at once with the same value or error;
  - otherwise it settles no earlier than `ms + minMs` after the call (800ms), with the same value or error.
  - A fast operation is never slower, and a loader that became visible at 300ms stays until at least 800ms.
  - One awaited delay; no timers are kept in components.
  - **Under a test runner** (`import.meta.env.MODE === 'test'`, or `VITEST` set) it returns `work` untouched when called with the default timing. This is the one test branch the maintainer allowed in product code, and it lives only here. An explicit timing always times, which is how the timing tests prove the rule. Real-host e2e against the built widget is not a test runner, so real timing applies there.
- **The UI half is CSS.** `minDelay()` holds back a result; it cannot hide a loader already drawn. So a loader starts hidden and shows after `MIN_DELAY.ms`:
  - keyframe `chat-show` (`from {visibility: hidden} to {visibility: visible}`), duration 0, delay `--chat-show-delay`, fill mode both, through the preset shortcut `anim-show-delayed`;
  - `--chat-show-delay` is a kit derived token whose value is `${MIN_DELAY.ms}ms`, so the CSS and the promise read one number;
  - `visibility`, not opacity: it switches in one step, and a hidden loader is neither clickable, focusable nor announced.
  - A loader still in the DOM at 300ms shows, and `minDelay()` keeps it there until 800ms. One that leaves earlier was never seen.
  - The kit `Loader` carries it, so a busy kit `Button` gets it too.
- **A loader the router mounts is `immediate`.** The router already waits `MIN_DELAY.ms` before it mounts its `pendingComponent`, so that Loader passes `immediate` (`Loader.Root`'s opt-out, default false) and leaves out the CSS delay: it shows at 300ms and the router holds it until 800ms, instead of stacking a second 300ms on top.
- **One loading state, `ctx.ui.Loading({title})`.** A loading state is an `Empty` with a spinner above a title. If only the spinner were delayed, the title would still flash, so `LoadingState` (`frontend-app-api/src/plugin/plugin-loader.tsx`) is a `role="status"` wrapper with `anim-show-delayed` around the whole thing. Its media is the small working spinner (`loader-circle`, `anim-tool-spin`, 24px, `text-chat-text-3`, no tile). Plugins reach it as `ctx.ui.Loading({title})`; the shell uses it directly.

## Where it applies (each once, generically)

| Where                                                                                           | How                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every query made through `@conciv/client`'s query utils (`makeQueryUtils`)                      | oRPC's `queryInterceptors` wrap the call in `minDelay()`, only for a query's first load (no cached data for its key). A refetch of data already on screen is left alone, so live data is never delayed. |
| `makeQueryUtils(client, {minDelay?})`                                                           | The timing is an option; with nothing passed it is `MIN_DELAY`, so every app call reads our constant.                                                                                                   |
| Every mutation through the same utils                                                           | `mutationInterceptors` wrap the call in `minDelay()`, so a Save button's busy state cannot blink.                                                                                                       |
| Plugin loading (`packages/frontend-app-api/src/plugin/bundle-source.ts`, behind `PluginLoader`) | The bundle load is wrapped in `minDelay()`.                                                                                                                                                             |
| The router                                                                                      | `defaultPendingMs: MIN_DELAY.ms`, `defaultPendingMinMs: MIN_DELAY.minMs` (TanStack's own option names).                                                                                                 |
| Anything that loads outside the utils (Insights' collection loaders, a plugin's own fetch)      | Calls `minDelay()` itself. Plugins import `minDelay`, `MIN_DELAY` and `MinDelayTiming` from `@conciv/frontend-plugin-api`.                                                                              |

Surfaces wait on data by reading it inside a Suspense boundary: Solid Query's `useQuery` suspends on a first-load read of `.data`. A hand-rolled `isPending ? <Loading/> : …` branch is replaced by that read. The recorder is the first: its loading states are a Suspense boundary whose fallback is `ctx.ui.Loading`.

## How it is proven

- **`minDelay()`:** a unit test in `@conciv/client` with fake timers. A 100ms result resolves at 100ms, a 350ms result at 800ms, a 2s result at 2s, a rejection keeps the same timing, and with the default timing under the runner it settles at once.
- **Utils:** a unit test passes `makeQueryUtils` an explicit timing (a new `{ms: 300, minMs: 500}`, so it times under vitest) with fake timers and an engine that answers in 350ms: a first load settles at 800ms or later, a refetch of cached data under 700ms, a mutation at 800ms or later.
- **UI:** the shell's plugin-tab journey checks that the loader is in the DOM and hidden at first, then shows.
- **Budget:** new cases are accounted for under the budget rules in the PR.
