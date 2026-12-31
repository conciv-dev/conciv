---
'@conciv/client': patch
---

The engine connection is plain TypeScript and has a shape. `makeEngineConnection` was 808 lines of one closure
holding ten unrelated concerns on an Effect runtime; it is now six files that import one way only, and no Effect
runtime at all. `engine-unreachable.ts` holds the error vocabulary every other file reads, `engine-connection-state.ts`
the observable state with its waiters and listener registries (`SubscriptionRef`, `PubSub`, `Deferred`, `RcRef`,
`FiberHandle` and the dispatch semaphore are gone: a synchronous transition cannot interleave with a socket write),
`engine-token.ts` the stored and sourced token, `engine-link.ts` the oRPC layer, `engine-trust.ts` the trust protocol,
and `engine-connection.ts` only the socket's own life — its `WebSocket`, the open timeout, the trust frame, the three
timers and the idle watch. `engine-connection-machine.ts` stays the pure transition and gains `callRetryDelayMs` and
`MIN_UPTIME_MS`, the two decisions that were living in the driver.

`makeEngineConnection` hands back its own `dispose`, which is idempotent, instead of relying on an owner: the engine's
servers source builds connections from node, where Solid has no owner and a registered cleanup never runs. The rpc
socket's peer is now oRPC's own `WebSocketLinkTransport`, one per socket attempt, so the connection machine is the
only thing that schedules a reconnect.

Three bugs go with the rewrite:

- A retired socket releases the calls bound to it with a typed `ENGINE_UNREACHABLE` reason instead of leaving them to
  hang or failing them for good. Each socket attempt owns an `AbortController` that is composed into the request
  signal in a transport interceptor, which `StandardLink` runs inside `RetryLinkPlugin`'s interceptor and re-enters
  once per attempt: aborting it rejects that socket's pending calls, while `shouldRetry` reads the outer caller signal
  and still retries over the next socket.
- Nothing writes to a socket that is not OPEN. Every outbound frame — the peer's requests, the `cancel` frame sent for
  each released call, and the trust frame — goes through one facade that checks `readyState` at the write, so a socket
  in CLOSING no longer prints `WebSocket is already in CLOSING or CLOSED state` to the page console.
- Disposing a connection ends an rpc event subscriber `done` instead of `failed`: an `ENGINE_UNREACHABLE` read is an
  orderly end of the shared event stream, not a failure, and the settings follower and the plugin rpc subscription
  stay quiet for it too.

The nine error sites of the old closure are classified one by one rather than converted together: a storage failure
that is not a refused permission, a listener that throws, and a page source that throws are reported; a token source
that rejects and a trust check that cannot reach the dev server are expected and say nothing, since a widget mounts
standalone all the time; and the trust frame's send failure is gone with the write guard that made it impossible.
