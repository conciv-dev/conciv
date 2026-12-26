# tanstack's browser part without Effect

Design for step 4 of conciv-dev/conciv-growth#292, after try-it (`725ac914b4`) and terminal (`2c25dddca6`).
Written from reading every affected file on `main`; the measurements below are facts, not estimates.

## What is actually in scope

tanstack has 15 files importing `effect`. Nine are reachable from the browser entry
(`./plugin-experimental`), six are engine-only and **keep Effect**:

| browser, in scope               | lines | Effect surface                                                              |
| ------------------------------- | ----- | --------------------------------------------------------------------------- |
| `plugin-experimental.tsx`       | 590   | `ManagedRuntime`                                                            |
| `router-adapter.ts`             | 312   | `Effect`, `Predicate`                                                       |
| `devtools-panel.tsx`            | 226   | `Effect`, `Queue`, `Stream`, `SubscriptionRef`                              |
| `devtools-flight.ts`            | 225   | `Effect`, `FiberMap`, `Option`, `Queue`, `Ref`, `Stream`, `SubscriptionRef` |
| `devtools-flight-animation.tsx` | 147   | `Deferred`, `Effect`, `Option`                                              |
| `query-adapter.ts`              | 123   | `Effect`, `Predicate`                                                       |
| `operations.ts`                 | 111   | `Effect`                                                                    |
| `error-ring.ts`                 | 68    | `Clock`, `Context`, `Effect`, `Layer`, `Ref`, `Stream`                      |
| `solid-runtime.ts`              | 27    | the three bridges; deleted outright                                         |

Engine-only, untouched: `index.ts`, `tools.ts`, `devtools.ts`, `serverfn-trace.ts`, `diagnostics.ts`,
`route-manifest.ts`.

`devtools-flight-machine.ts` (137 lines) is a pure machine and is **not touched**, like try-it's and
terminal's before it.

## Three findings that shape the work

### 1. `watch` is a cross-plugin seam, and it gates this slice

`ReactTree.watch(match): Stream.Stream<T | null>` (`frontend-plugin-api/src/page.ts:87`) has exactly one
implementor, `plugins/page/src/renderer.tsx:193` (`watchFibers`), and exactly one consumer,
`plugins/tanstack/src/devtools-panel.tsx:187`:

```ts
runInOwnerScope(current.watch(match).pipe(Stream.runForEach((value) => SubscriptionRef.set(found, value))))
```

That is step 2 of #292, which has sat unsized because its consumer was never found. It is not independent:
**tanstack's panel cannot stop consuming a `Stream` until `watch` stops returning one**, and the change spans
the published API type, page's implementor and tanstack's consumer. It must land first, or in the same change.

### 2. Browser Effect spans are decorative

`operations.ts` names spans through `Effect.fn('tanstack.operations.run')`. Nothing in the window exports
them: there is no tracer in `packages/app/src`, `packages/frontend-defaults/src` or `packages/client/src`, and
the plugin API exposes no span primitive to a browser part at all. Dropping them loses nothing observable, as
it did for try-it and terminal. Where a span marked work worth seeing, a `ctx.log` line with fields replaces
it — not a new mechanism.

### 3. `error-ring.ts` is dependency injection, not behaviour

`ErrorRingService` is a `Context.Service` with a `Layer`, consumed by `operations.ts` as `yield* ErrorRingService`.
The ring itself is a bounded buffer over `Ref` plus a `Clock` read. In the browser it is one object with one
method; it becomes a plain value the caller passes, and the `Layer` disappears with the runtime.

## The shape everything moves to

Settled by try-it and terminal, and by opencode
(`_ref/opencode/packages/ui/src/overlays/mcp-sign-in/mcp-sign-in.ts`):

- one `createSignal` per machine state, never a signal mirroring a machine effect;
- plain `let` handles for timers and `AbortController`s that the machine's effects start and stop;
- `dispatch` reads `untrack(state)`, sets only when the state changed, then runs effects through `run(effect)`;
- machine-driven async is `queryClient.fetchQuery` on a named `queryOptions` factory, dispatching back keyed by
  attempt; `useQuery` is for render-driven data; a write is a plain promise with `.then(ok, err)`;
- `onCleanup` disposes, and a disposed driver dispatches nothing;
- **nothing hand-rolled** where a library does it. If the plan seems to require a hand-written retry, back-off
  or delay, that mechanism belongs elsewhere — say so instead of writing it.

## Proposed split: three lanes, in order

### Lane A — `watch` stops returning a `Stream` (prerequisite)

Touches `frontend-plugin-api/src/page.ts`, `plugins/page/src/renderer.tsx` and
`plugins/tanstack/src/devtools-panel.tsx`.

The contract becomes one a Solid consumer can hold without Effect. Two candidates, and the lane must pick with
evidence rather than taste:

- an accessor plus a disposer — `watch(match): {value: Accessor<T | null>, stop: () => void}`, which the panel
  reads directly and `onCleanup`s;
- a callback subscription — `watch(match, (value) => void): () => void`, the shape `createKeyed` already wraps
  everywhere else in this repo.

`watchFibers` keeps its own internals for now; only the boundary changes. The published API moves, so this is
the one lane needing a changeset and a tsnapi snapshot regeneration.

### Lane B — adapters, operations and the error ring

`query-adapter.ts`, `router-adapter.ts`, `operations.ts`, `error-ring.ts`. Request/response code: typed
failures become thrown catalogued errors, `Effect.try` becomes `try`/`catch`, `Effect.fn` spans go, the
`Context.Service` becomes a parameter. No streams, no fibers, no timers. Independent of lane A.

### Lane C — the devtools flight and panel

`devtools-flight.ts`, `devtools-flight-animation.tsx`, `devtools-panel.tsx`, `plugin-experimental.tsx`, and
`solid-runtime.ts` deleted. Depends on lane A. The genuinely hard part of the slice:

- `Stream.mergeAll` of three sources into one `runForEach(dispatch)` becomes Solid's own reactivity: stored
  buttons are a `createMemo` over the store, the announced×layout product is a `createMemo` feeding
  `readPageEvents`, and the `Queue` inbox becomes direct synchronous `dispatch` calls. The merge exists because
  Effect needed one consumer; Solid does not.
- `FiberMap<Devtool>` keyed cancellable flights become one `Map<Devtool, AbortController>` — or whatever
  `addFliers` ends up exposing, since the animation is the thing being cancelled.
- `Deferred` awaiting a flier's `ref` callback becomes `Promise.withResolvers`, and `Effect.timeoutOption`
  becomes `AbortSignal.timeout`.
- `Stream.callback` wrapping `window` listeners becomes `@solid-primitives/event-listener`, as terminal's
  equivalent did.
- `plugin-experimental.tsx` loses its `ManagedRuntime` last.

## What must not change

- `devtools-flight-machine.ts`, byte for byte.
- The existing e2e cases, which are the proof behaviour did not move.
- `createScopedRuntime` in the plugin API: after terminal, `plugins/page/src/renderer.tsx` is its last caller,
  and its deletion is the final step of #292, not this one.

## Risks worth stating before anyone starts

- **Lane C is the largest single rewrite in #292 so far** — about 1,200 lines against terminal's 380 — and its
  three-source merge is the only place in the plugin where ordering between stored state, page announcements
  and layout changes is load-bearing. A dropped or reordered event shows up as a devtools button that never
  flies, or flies twice.
- **Coverage is thin.** The flight logic's proof today is its machine's unit tests plus whatever the e2e
  covers; the merge itself has no test. Lane C should add one case at the level the rewrite risks — a devtool
  announced while a tab is closed, then shown — and raise `testBudget` by exactly that case.
- **Lane A changes a published API**, so it needs its own changeset and a regenerated tsnapi snapshot, and it
  cannot be squashed into lane C.
