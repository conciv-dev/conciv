# client/src

## Overview

Source for @conciv/client, one client in three flavours, one directory each. `promise/` is the base: plain TypeScript over the oRPC contract, the engine socket and its retry loop, typed plugin rpc, settings, and the chat connection that carries every turn on `rpc.chat.send` and every rejoin on `rpc.chat.join`. `solid/` is the Solid layer over it: the chat session, engine reachability wired into TanStack's onlineManager, and the one patched TanStack Query copy the widget and every plugin share. `effect/` is the Effect-typed rpc types only. Zero UI.

## Layout

```
src/
  promise/             the base flavour, the `.` and `./promise` entries
    index.ts           the entry's export list
    client.ts          Conciv.make and ConcivClient, the one client every reader uses
    rpc.ts             makeRpc, rpcMethod, PluginClient - typed plugin rpc
    events.ts          ConcivEvent
    shared-events.ts   the one event subscription every reader shares
    plugin-info.ts     PluginInfo
    servers.ts         ServerRef, Servers
    settings.ts        createClientSettings, mergeSettings, latest
    engine-client.ts   EngineClient, makeRpcClient, makeEngineRpcClient, rpcGroups
    route.ts           engineTarget, makeRoute
    chat-connection.ts chatConnection, readingValues, and the @tanstack/ai-client re-exports
    min-delay.ts       minDelay
    query-utils.ts     makeRouterUtils, makeQueryUtils (framework-free)
    connection/
      timings.ts       EngineConnectionTimings, the defaults, reconnectDelay, the close codes
      trust.ts         the trust reducer, its store, EngineTrust and trustedAgain
      token.ts         the engine token: read, store, forget, watch, and the socket url
      unreachable.ts   engineUnreachable, isEngineUnreachable, the messages, the log writers
      link.ts          the oRPC StandardLink assembly and RpcClientContext
      connection.ts    makeEngineConnection - the socket loop
  solid/               the `./solid` entry
    index.ts           the entry's export list
    chat-session.ts    createChat, createChatSession
    handoff.ts         one composer submission per session, through to admission
    handoff-machine.ts the handoff phases
    use-chat-session.ts useChatSession
    reachability.ts    engineOnline, sustainedEngineOffline, setupEngineReachability
    query.ts           the @tanstack/solid-query re-exports
  effect/              the `./effect` entry
    index.ts           the entry's export list
    rpc.ts             the Effect-typed RpcApi / RpcClient types
  magic-link.ts        the `./magic-link` entry
```

- The flavour boundary is the module graph, not a convention. `solid/` imports `promise/`; `promise/` imports neither `effect` nor `solid-js`; only `effect/` imports `effect`, and only as types. A `no-restricted-imports` override in the repo-root `.oxlintrc.json` bans `effect`, `effect/**`, `@orpc/effect` and `@internal/log` under `promise/**` and `solid/**`, because one such import ships the Effect runtime into the widget bundle. Transitivity needs no rule: every shared file lives under `promise/`.
- One `tsdown` build holds all four entries in one `entry` array, so rolldown hoists the shared modules into one chunk. This is load-bearing: `promise/` needs `focusManager`/`onlineManager` from `@tanstack/query-core` and `solid/` needs the patched `@tanstack/solid-query`, and two builds would ship two `query-core` copies - two `onlineManager`s and two `QueryClient` contexts in one widget, which is what the `no-restricted-imports` rule on the TanStack Query packages exists to prevent.
- The client imports no logger. Every diagnostic goes to an injected, optional `Log` from `evlog` (`makeEngineConnection`, `createClientSettings` and `makeRpc` each take one), wrapped so a throwing writer cannot take down the path that made it; with no logger, nothing is written and no console fallback is invented at this layer. `@internal/log`'s index re-exports the Effect-based `Log`, so importing it would ship the runtime whatever the call sites did.
- `magic-link.ts` (importing only `@conciv/protocol/magic-link`): `consumeMagicLinkCode()` reads `#conciv_otp=` from the page URL and removes it at once, as devframe's `consumeOtpFromUrl` does: reading and the history replace each sit in a try/catch, and an empty code counts as none. Unlike devframe it passes the history state without Next's `__NA` key (`stateForNextRouterSync`) and with every other key, so Next syncs its router to the stripped URL instead of writing the code back on its next server refresh.

## The connection

`promise/connection/connection.ts` is one loop, not a state machine with an interpreter.

- **One lifetime.** A single `AbortController` for the whole connection, aborted by `dispose()`.
- **`attempt(generation)` returns a reason and never throws.** It resolves the token, opens the socket, proves it opened, publishes reachability, consumes until close, and releases everything it acquired - socket, its four listeners, the open timeout, the stall watchdog, the per-attempt `WebSocketLinkTransport` and its `released` controller - in one `finally`. Its answer is a close code and how long the socket stayed open.
- **`run(generation)` owns the retry policy** as ordinary locals: a `retries` counter reset when the socket stayed open past `MIN_UPTIME_MS`, `reconnectDelay(retries, timings)` before each reconnect, and the `/health` probe before a reconnect that followed a close. A probe that goes unanswered counts as another retry and backs off again.
- **Supersession is one `generation`**, bumped by `reset()` and by the page becoming visible, compared in the loop condition and re-checked after every `await`. There is no per-resource generation.
- **The page-visibility gate is a loop condition.** While the page is hidden the loop awaits a change instead of scheduling a retry, which is what keeps a closed panel closed against an unreachable engine. Hiding the page also drops the live socket; showing it supersedes and reconnects at once.
- **The stall watchdog is armed only while event streams are held.** One `watchers` counter, incremented in `watchWhileOpen` and decremented in its one `release`, and a socket that delivers no frame for `idleTimeoutMs` (45 s by default, the engine's heartbeat comes every 15 s) is closed, which the loop sees as an ordinary close and reconnects after a health probe.
- **`live` is the one binding the outside world reads.** The link's `send` awaits it with the `callDeadlineMs` budget and fails with `ENGINE_UNREACHABLE` when it does not arrive; a streaming retry awaits it without a deadline. There is no predicate over a socket phase anywhere, so a call can never settle on a state nobody is watching for.
- **The framing is `WebSocketLinkTransport` from `@orpc/client/websocket`**, one per attempt, with its own `reconnect` off. The reconnection stays in `run`, where it is readable.
- A socket the engine closes with 1001 (going away: a graceful stop, `closeLiveSockets` in `@conciv/serve`) ends the loop rather than backing off: the connection goes offline and opens again on Retry (`reset`), when TanStack's `focusManager` reports the page shown again, or when the next call asks for a socket. A socket closed with 1008 ends the loop too, after the trust reducer's `revoked`. Any other close keeps the back-off.

### Trust

`promise/connection/trust.ts` is a pure reducer - `transitionTrust(state, event)` over `{trust, token}`, answering a new state and a list of effects - plus the store that performs those effects and the `EngineTrust` facade over the rpc. It has no socket field: the socket half of the old machine is the loop above. `packages/test-utils`' fake engine drives this reducer to emulate an engine, so the trust rules live here once and are not restated in test code.

- `trusted` / `trust-refused` carry `string | undefined`, so a token that is absent is absent rather than an empty string, and only a token that is there is stored or forgotten.
- `unauthorized` distrusts only the token the connection still holds; `revoked` is the 1008 close distrusting whatever it sent; `revoked` stays `revoked` under a second refusal with no token.
- `trust-unanswered` moves `checking` to `unreachable` and leaves any settled status alone; `token-stored` rechecks a stored token unless the trust is already `trusted`; `gone` (dispose) moves to `unreachable`, so a wait whose `ready` accepts it (the widget's `callsOnceConnected`) ends with the connection instead of holding its caller for the life of the page.
- A socket that opens while the status is `unreachable` asks for trust again.

## Invariants

- The trust frame (`connection/connection.ts`): sent first on every socket open, `{type: 'conciv:trust', token?, page?}`, with no `token` key at all when the connection holds none, and `page` the whole `BrowserTab` (`id, url, title, focused, visible`) read at send time from the `page` source `makeEngineConnection` was made with (`EngineConnectionSetup`). A connection has its page for its whole life: there is no verb for attaching one later and none for releasing it, so a page cannot outlive its socket. A connection made with a page asks for its socket at once, because registering that page is what it is for; a connection made without one stays closed until a call or a trust check needs it. A source that throws is logged and the frame goes without a page, so the handshake still completes. The engine shows that page while the socket is trusted, and lists it as a page to authorize while it is not
- `engineTokenStorageKey(apiBase)` (`connection/token.ts`): the one speller of the `localStorage` key a browser keeps its engine token under, `conciv:engine-token:` plus `normalizeApiBase(apiBase)` (origin plus path, no trailing slash). The connection reads, writes, forgets and watches the token through it, and `conciv auth grant` prints the key it answers, so no caller spells the key itself. Every access, the resolution of `localStorage` included, sits inside one try: in Firefox with site storage refused the access itself throws `SecurityError`, and a refusal is answered with the fallback rather than reported
- `makeEngineRpcClient(connection, from)` (`engine-client.ts`), `from: {session?}` (default `{}`): every call carries the session `from.session()` names in its oRPC client context (`concivSessionId`), and `callHeaders` (`connection/link.ts`) sends it as the `x-conciv-session-id` header when set. A call's page is the page its socket presents, never a header
- `callHeaders` (`connection/link.ts`) is the one codec from a call's client context to headers, for the socket and for fetch: `concivSessionId`, and an outside caller's `concivOrigin` (`'hub'`, `x-conciv-origin`), `concivClient` (`x-conciv-client`) and `concivHarnessSessionId` (`x-conciv-harness-session-id`). `makeRpcClient(apiBase, {token, headers, context})` sends its static headers (the contract version and any given) plus `callHeaders` of each call's context, over `context` as the default for every call
- `trustedAgain(trust, signal, ready?)` (`connection/trust.ts`): resolves once the trust status satisfies `ready` (`trusted` by default) or the signal aborts
- `setupEngineReachability` (`solid/reachability.ts`): feeds the connection's reachability into onlineManager, which keeps its own window online/offline listeners, and restores the default listener on release
- `SharedEvents.make` (`shared-events.ts`): one event subscription shared by every reader; each (re)open starts with `server.connected`, which a reader that joins late also gets, its cue to resync; a reader 4096 events behind is failed
- `received` (`client.ts`): the shared stream's feed is one `event.subscribe` call; it has no reopen loop of its own. Over the engine socket, oRPC's `RetryLinkPlugin` (`connection/link.ts`) reopens it after a drop once the socket is open again, so every reader sees a fresh `server.connected`; an `event.subscribe` the engine ends cleanly is treated as a dropped socket (the link's `endedAsDrop` closes the socket, which the loop reconnects on its back-off, reset after `MIN_UPTIME_MS` of uptime) and then reopened the same way; a subscribe refused with `UNAUTHORIZED` is retried once the connection's trust is `trusted` again (`trustedAgain`, the same wait the chat streams use). The status (`ClientConnectionStatus`) is `connected` on `server.connected`, `reconnecting` on a retry (`connecting` on a retry after a login refusal), `connecting` when the last reader leaves. Over plain fetch (`makeRpcClient`, one-shot cli calls) nothing reopens the stream
- `overRpc` (`chat-connection.ts`): one TanStack AI `rpcStream` adapter; a turn is `rpc.chat.send`, carrying the `model` and `effort` the send's body holds, and `joinRun` is `rpc.chat.join`, and the rpc retry resubscribes a dropped stream from its last event id; a resume the engine refuses with `UNAUTHORIZED` (the run's stream was cut by a revoke or logout) waits until the api base's trust is `trusted` again and resumes, while a turn refused before its stream began fails as before
- `send` (`chat-connection.ts`): for ChatMessages sends only the last turn from the last user message
- `announcedRuns` (`chat-connection.ts`): stops at the first announcement read after its scope aborts, so a closed chat never drains a backlog of announcements into hydrate calls; joins a pushed run only when `sessionRunEvent.parse` succeeds and `options.joinsRun(runId)` is true
- `finishedOnItsLifecycle` (`chat-connection.ts`): a joined run (announced, or `joinRun`) that reports its own `aborted` run lifecycle (a stopped run, which has no `RUN_FINISHED`/`RUN_ERROR`) is closed with a `RUN_FINISHED` for that run, so a client that joined it stops generating; a completed or failed run ends on its own `RUN_FINISHED`/`RUN_ERROR`, which the server sends after the lifecycle
- `merged` (`chat-connection.ts`): aborts all sources when any finishes
- `sessionEvents`, `joinRun`, `send` (`chat-connection.ts`): no retry of their own. `chat.events`, `chat.join` and `chat.send` reopen through the engine connection's one `RetryLinkPlugin` path (`retryDelay`/`streamRetriable` in `connection/link.ts`): after a drop once the socket is open again, resuming from `lastEventId`; a stream refused with `UNAUTHORIZED` reopens once the trust is `trusted` again
- `latest(layers, key)` (`settings.ts`): the one reader of a user setting that the engine and the widget share - it answers the last layer that defines the key, else that key's fallback in `PREFERENCES` of `@conciv/types/preferences`. Whoever loads the layers hands them over decoded (`decodePreferences`) and ordered, lowest priority first, so a settings row's own source writes the order and the reader never restates it. A read costs one scan of the layers, never a decode. `mergeSettings` is the project-over-global merge for the raw per-scope records the settings screen shows

## The chat session (`solid/`)

The Solid client-side chat session wraps `useChat` from `@tanstack/ai-solid` with run lifecycle tracking, hydration, stop and approval decisions, over a connection the caller supplies. `createChatSession` takes the session id, a `connect(callbacks)` that returns the connection, and the `stop` and `decide` network callbacks; `useChatSession` is that wiring over `chatConnection`.

- `chat-session.ts:newerRun` / `receive` - hydration does not overwrite a run that started later, or the same run when it is already terminal; and no event at all, hydrated or streamed, puts a run the session already holds as terminal back to a running or stopping phase, so a lifecycle that was in flight when Stop was pressed cannot resurrect the stopped run.
- `chat-session.ts:readHarness` - the harness that produced a message, by message id, merged from every hydration's `messageHarness`; `undefined` for a message no hydration named.
- `chat-session.ts:loadFailed` - the history load failed when the chat's current error is the error of the latest history load itself: the session's `hydrate` wrapper records the error of a load with no `before` cursor (older pages, which pass `before`, never count) as `historyError` in its `served` store, rethrows that same object so the library sets it as `chat.error()`, and clears it on the next successful load; any other error (a refused or failed send, an empty thread or not) is never a failed load; the loading state itself is `useChat`'s `isHydrating`, which goes false on success or failure.
- `chat-session.ts:onApprovalAsk` - pending approvals are deduplicated by `approvalId`.
- `chat-session.ts:joinedRun` - does not join a run the local chat owns (loading, or the same `runId`), nor a run this session already knew that is no longer running in its `runSource` (checked again after the window fetch, so a stop that lands while the fetch is pending also declines), so an announcement that lands after a stop cannot bring the run back as running; nor any run while the chat's history load has failed: that chat is reopened, never patched, so its load error and Retry stay. A run the session never saw (another client's, even one already finished) is still joined so its end refreshes the session list.
- `chat-session.ts:onLifecycle` - an `aborted` lifecycle for the run the local chat is still loading (the same `runId`, as another client stopped it) calls `chat.stop()`, because a stopped run's stream carries no `RUN_FINISHED`; a lifecycle for any other run never touches the local turn.
- `chat-session.ts:stopRun` - the stop is optimistic: in the press's own tick it marks the run source `aborted` and calls `chat.stop()`, so the local stream halts and the view reads stopped before any rpc answers; nothing waits on the engine to show it. The rpc and the reconcile run behind that: before `chat.stop()` it starts waiting for the run's terminal lifecycle or the end of the send stream (`runEnds`), whichever comes first, so every event the engine sent before that lifecycle (the interrupted tool results, nested ones included) is in the turn, and the cut stream's own end is one of those ends; then `options.stop`, then the wait, then one `refresh()`, whose stopped message carries `stopReason: 'aborted'`, the one source of the Stopped line once the run is no longer the last turn. A run source already terminal when Stop is pressed is left as it is (`stoppedRun`), so a completed run is never relabelled aborted; the local stream is cut all the same, which is what frees the composer. A refused `options.stop` puts the run source back as it was, unless an event has since replaced it, and hands the error to `options.onError`; the local stream stays cut, so the session reads running again (status bar, narration row, `runInProgress`) while the composer, which follows the local stream, reads free until the next event. Output the agent sent before the stop landed stays in the turn, followed by the Stopped line.
- `chat-session.ts:stop` - a Stop pressed while a turn is in flight but before the engine has acknowledged it (no running lifecycle yet, and no lifecycle for the local run) is queued: the run state moves to the `stop-queued` phase with the local run id (`null` for a run the engine started), `stopping()` is true from that instant (so "Stopping…" shows and Stop, Escape and Send are blocked), and the local stream is not cut. When the local run id is known, the same press also sends `options.stop([runId])` so the engine aborts a run a plugin prompt hook is still preparing (`stopPreparing`); the session stays queued whatever the answer (a rejected call goes to `options.onError`), and the aborted run's stream error then ends the phase through `withdrawn` below. The phase ends on events only: the first lifecycle for that run (any running lifecycle when the run id is `null`) moves it back to `known`, and a running one then runs `stopRun` with its id; a chat error while queued (the send failed or its stream ended with no lifecycle) moves it to `withdrawn`, holding that error: the session's `error()` hides exactly that error (so no run error row and no load failure shows for it), `withdrawn()` is true, and the session's `sendMessage` drops the message from the last user message on and rejects, so the caller can put the text back. A later send resets the chat error, which ends the hiding. A queued phase whose local run is gone (`chat.runId()` changed or the chat is idle) reads as not stopping and is never released, so it cannot stop a later run. There is no timeout.
- `chat-session.ts:decide` - sends the reply and withdraws the card once the server answers, either way; it never sends a chat message.
- `chat-session.ts:createChatSession` - `useChat` is configured with `persistence: true`, `history: {pageSize: CHAT_HISTORY_PAGE_SIZE}` (50), `live: true`, `queue: 'queue'`.
- `chat-session.ts:messages` - the list the UI renders follows the live `chat.messages()` at most once every 16 ms (`createScheduled` with `throttle`, trailing, so the newest list always lands), at once when the run stops streaming (so the last chunk lands with the status that says the run ended), and at once when the tab becomes visible again. Every piece of session logic (`stop`, `refresh`, `joinedRun`, `sendMessage`'s refusal check) reads and writes the live list, never this one.
- `chat-session.ts:refresh` - stored message ids are the rendered ids, so a refresh stitches by id: messages shown before the refreshed page's first message stay in front of it. A page that starts past everything shown, an empty chat included, pulls the pages before it until it reaches a shown message (or the thread start), so loaded history is kept and the gap is filled. Messages added while the fetch was in flight (a send right after Stop, and its streamed reply) are not in the fetched page, so the refresh keeps them after it instead of dropping them; `joinedRun` applies its window the same way.
- `chat-session.ts:neverLeft` remains the rejection policy for direct callers without a composer handoff. A receipt for their run takes precedence over a later stream error.
- `chat-session.ts:outsideCalls` / `stopOutsideCall` - the session's outside-agent calls from the `conciv.outside-call` events, every running one and the last ended one; a link that went live again drops the running ones, since their end may have passed while it was down. `onlyOutside`: while an outside call runs and the session has no run of its own (no local send, no run lifecycle going), `status()` reads `ready`, `sessionGenerating()` false and `runInProgress` false, so the composer stays free; the outside call's own `RUN_STARTED`/`RUN_FINISHED` still reach the chat, which streams and ends its message with them.
- `handoff-machine.ts` tracks one composer submission per session. The session keeps its serialized message in tab storage from upload through admission. The connection binds the actual user message id and run id at send. A matching `conciv.message-received` clears it even if the run later fails. A local command or a queued message never enters the wire phase. The upstream queue remains memory-only.
- `handoff.ts` checks the transcript on a missed receipt, on stream settlement without a receipt and on reload. It follows older pages by cursor. A read failure keeps the handoff for retry. Only a completed check with no active matching run and no user row can return a submitted message. A pre-wire interruption can return immediately. The next mounted composer consumes it once after loading its own draft.

## Side Effects

- `close` (`chat-connection.ts`): aborts every stream the connection opened
- `hydrate` (`chat-connection.ts`): the `rpc.chat.hydrate` RPC
- `createChatSession` (`solid/chat-session.ts`): opens the connection through `options.connect` and closes it in `onCleanup`; its `send` wrapper reports the run ended (`runEnds`) when the send stream ends, however it ended - a failure, a normal end, or the abort `chat.stop()` raises - because that stream is this client's only view of the turn. `stopRun` / `refresh` / `decide` call the supplied network callbacks and `chat.sendMessage`
- `useChatSession` (`solid/use-chat-session.ts`): calls `rpc.chat.stop` and `rpc.chat.permissionDecision`

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/client` from the repo root (turbo builds the package and its dependencies first)
- Typecheck and lint: `cd packages/client && pnpm typecheck`, then `pnpm lint` at the repo root
