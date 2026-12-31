# The client connects without a runtime

The last Effect in the browser is `@conciv/client`'s connection layer. This says what is there, what it
does, and what has to be true of whatever replaces it. It is written before any code because the slice
before it — the page plugin — was dispatched on a boundary I had guessed, and the guess was wrong: three
files I called engine (`page-root.ts`, `open-source.ts`, `attachment.ts`) import nothing from
`backend-plugin-api` and are called straight from browser code. A lane cannot recover from a brief whose
map is wrong; it can only concentrate the damage, which is what it did.

## What is actually there

Measured on `origin/main`, by `git grep` and by counting primitive uses per file:

| file                                      | Effect uses | import                              |
| ----------------------------------------- | ----------- | ----------------------------------- |
| `connection/engine-connection.ts`         | **159**     | `effect/socket`, `@orpc/effect`     |
| `connection/browser-transport.ts`         | 4           | `{Socket}`, `{Effect, Exit, Scope}` |
| `connection/engine-connection-machine.ts` | 2           | `{Match}`                           |
| `plugin/rpc.ts`                           | 2           | `{Effect}`                          |
| `settings/settings.ts`                    | 2           | `{Effect}`                          |
| `plugin/effect-rpc.ts`                    | 2           | `import type` only                  |

`engine-connection.ts` is 808 lines. Its primitives, by frequency: `Effect.flatMap` ×10, `Effect.catch`
×10, `Effect.asVoid` ×10, `Effect.gen` ×9, `Effect.forkIn` ×5, `Stream.filter` ×5, `FiberHandle.run` ×4,
`FiberHandle.make` ×4, `Effect.tryPromise` ×4, `Stream.runHead` ×3.

Everything else is small. Four of the six files are a handful of lines each, and one is type-only.

## The fact that changes the shape of this work

**A plain oRPC client already exists in the same directory.** `connection/rpc-client.ts` is 97 lines of
`createORPCClient` + `RPCLink` over fetch, with `ResponseValidationLinkPlugin`, and it imports no Effect at
all. `index.ts` exports both it and the Effect path.

So this is not a rewrite from nothing. It is one Effect path standing beside a plain path that already
works, and the question is what the Effect path does that the plain one does not.

## What the Effect path does that the plain one does not

From `engine-connection.ts`'s exported surface and its primitives:

1. **A WebSocket, not fetch.** `Socket.fromWebSocket`, `Socket.WebSocketConstructor`, a `Ref` holding
   `Option<WebSocketLike>`, and `closeCode()` reading `Socket.SocketCloseError`. `rpc-client.ts` is fetch
   only.
2. **Server-pushed events as a stream.** `Stream.filter` / `Stream.runHead` over frames, including the
   trust frame (`SOCKET_TRUST_FRAME`).
3. **Supervised background work.** `FiberHandle.make`/`run` ×4 and `Effect.forkIn` ×5 — one live fiber per
   concern, replaced rather than accumulated, and torn down with the scope.
4. **Trust and reachability as listeners** — `TrustListener`, `ReachabilityListener`, `trustedAgain`.
5. **Retry.** `RetryLinkPlugin` from `@orpc/client/plugins`, which is NOT Effect — it already works on the
   plain client.

Only 1-3 need Effect. 4 is plain callbacks. 5 is already plain.

## What must be true of the replacement

These are the questions the work answers. They are not a design; a lane proposes the design and shows it
meets them.

1. **Who owns the socket's lifetime?** Today a `Scope` closes it. In the browser the owner is a Solid
   owner or an `AbortController`, and the spec's rule holds: the driver holds only handles to resources
   that must be released. Name the owner for every resource the connection opens.
2. **What replaces one fiber per concern?** `FiberHandle` guarantees that starting a new one retires the
   old. An `AbortController` per concern in a `Map`, aborted and replaced on restart, is the obvious
   answer — the whiteboard and recorder slices both landed on it. Whatever is chosen must make the same
   guarantee, and losing it means two readers on one socket.
3. **What replaces `Stream` over frames?** An async iterator over the socket's messages is the small
   answer, and `for await ... of` with an abort signal is how the merged slices consume one. The filter and
   `runHead` cases are a first-match await.
4. **Does a decision move into a machine?** `engine-connection-machine.ts` already exists and is already
   pure apart from two `Match` uses. Every decision the connection makes — trust changed, reachable,
   should retry, resume from `lastEventId` — belongs there, and the driver only performs. Say which
   decisions move and which are genuinely plumbing.
5. **What does NOT change.** `RetryLinkPlugin`'s behaviour is load-bearing and subtle: `retry:
   POSITIVE_INFINITY`, `shouldRetry: retriable` which EXCLUDES `ORPCError`, a 3s `callDeadlineMs`, and
   resumption from `lastEventId` that the engine sets. It is already plain. Do not reimplement it, and
   state for each deleted retry what the old one did and what now does it.
6. **What `plugin/effect-rpc.ts` is for.** It is type-only and exists so a plugin whose engine half IS
   Effect can be typed. Removing it would be removing a type, not a runtime. Decide explicitly whether it
   stays, and say why.

## The boundary, stated so no lane has to guess

The page slice failed twice on this, both times mine, so it is written out.

**A package has two entries and picking the wrong one inverts the answer.** In the page plugin, `page.ts`
imports `@conciv/backend-plugin-api` and is the ENGINE entry; `builtins.ts` imports `renderer.js` and is
the BROWSER entry. Walking from `page.ts` reported 14 Effect files and sent a lane to clear files that
legitimately keep Effect. Walking from `builtins.ts` reported 6, which was the real work. **Walk from the
entry that does NOT import `backend-plugin-api`.** For `@conciv/client` that is `src/index.ts`, and it has
no engine twin — confirm that before starting rather than assuming it.

**A per-file grep is not an answer; the graph is.** `@conciv/frontend-plugin-api` was reported Effect-free
because `src` holds no `from 'effect'`. It is not: `internal.ts` imports `evlogLoggerLayer` from
`@internal/log`, whose `effect-log.ts` imports `{Cause, Context, Layer, Logger, References, Tracer}`. The
walk must follow imports **through packages**, not only relative `./x.js` ones, and must include dynamic
and lazy imports — a static-only walk of the page plugin found 39 files where the lane's found 49.

Before the work starts, that walk is run from `packages/client/src/index.ts` and every file on it is listed
in the brief, by path, as in-scope or out.

**One known exception, already scoped elsewhere.** `@internal/log`'s browser path carries Effect into every
widget bundle. It is shared with engine code, so it is its own slice and is NOT part of this one. Do not
let a lane "fix" it here.

## Every resource is owned, or this slice has made things worse

This is the point of the whole exercise, not a style note. Effect's `Scope` released things
**automatically**: when the scope closed, the socket closed, the stream readers stopped, the forked
fibers were interrupted and the timers were cancelled. Replace it with a hand-held `AbortController`
that somebody must remember to abort, and a widget that unmounts leaves a live socket, a reader
holding its frames and retry work still running. That is a real leak, measured in sockets per
navigation, not a tidiness complaint.

`engine-connection.ts` holds, today, all of this under one scope: `FiberHandle` x4, `Effect.forkIn` x5,
`Scope`, `PubSub`, `Queue`, `SubscriptionRef`, `RcRef`, `Semaphore`, `Stream`, plus the WebSocket
itself through `effect/socket`.

So the brief carries a table, filled in before any code is written, and the review checks it line by
line:

| resource                  | released today by         | released after by | when |
| ------------------------- | ------------------------- | ----------------- | ---- |
| the WebSocket             | `Scope` close             | ?                 | ?    |
| each `FiberHandle`        | scope close / replacement | ?                 | ?    |
| each `forkIn` fiber       | scope close               | ?                 | ?    |
| the frame `Stream` reader | scope close               | ?                 | ?    |
| retry timers              | scope close               | ?                 | ?    |

A row whose "when" is "the caller calls `dispose()`" is not an answer unless something **owns** that
call. The owner is a Solid owner or an `AbortController` held by one.

**`createSimpleContext` cannot be used inside `@conciv/client`, and this spec said otherwise before it
was checked.** `@conciv/frontend-plugin-api` depends on `@conciv/client`, so importing the primitive
back would be a workspace dependency loop, which `AGENTS.md` forbids through any field.

Inside the client, ownership is Solid's own: `@conciv/client` already depends on `solid-js`, so
`onCleanup` for anything that must be released, and `getOwner()` + `runWithOwner(owner, ...)` wherever
cleanup is registered from a callback, a `.then()` or a timer.
`packages/plugins/recorder/src/browser-driver.ts` is the precedent.

`createSimpleContext` belongs one layer up, where the widget already holds the connection:
`packages/frontend-defaults/src/app/browser-engine.ts` keeps `held.connection` and calls `dispose()` by
hand on every reconnect — released by remembering rather than by owning — and
`app/engine-provider.tsx` is already the provider around it. That is a follow-up, not this slice.

What this slice owes that layer is ONE disposal that is total: a single call releasing the socket, every
reader, every replacement controller and every timer, with nothing left needing a second call. Then the
layer above can own it with one `onCleanup`, and later with `createSimpleContext`, without reaching
inside.

The trap that has already cost this repo a bug: **an `onCleanup` registered where no Solid owner is
active never runs.** `init` runs inside the provider component, so an owner is active there. A callback,
a `setTimeout`, a `.then()` or an async continuation is not, and an `onCleanup` inside one is silently
dead. Where the connection must register cleanup outside the owner, it captures the owner with
`getOwner()` and uses `runWithOwner(owner, ...)`, which is what `recorder/src/browser-driver.ts` does
and why its timers do not leak.

**How a leak is proven absent, not asserted:** mount the widget, let the socket connect, unmount it, and
show that the socket is closed and no reader or timer survives. A unit test that never mounts cannot
show this.

## How it is proved

- Every suite that touches the connection, run by the orchestrator, not the lane.
- The widget run live against a real engine: open a page, let the socket drop, let it come back. A green
  unit suite does not prove a reconnect.
- `git grep "from 'effect'" -- packages/client/src` returns only what question 6 decided to keep.

## Why this is one PR and the page slice is another

The page plugin and the client share no files. The client is where the risk is: 159 Effect uses in one
808-line file that every widget session depends on for its socket. It merges on its own, after the page
slice, so a regression has one place to come from.
