# client/src

## Overview

Source for @conciv/client: one client, `ConcivClient` (`Conciv.make`), over the plain oRPC contract client, oRPC TanStack Query utils, a chat connection that carries every turn on `rpc.chat.send` and every rejoin on `rpc.chat.join` over the browser rpc socket and merges four event sources (its turns' subscription, the session's `rpc.chat.events` stream, the runs that stream announces and the runs handed over to it), and engine reachability tracking wired into TanStack's onlineManager.

## Layout

- `connection/`: the engine socket, its connection machine, trust, reachability and the typed oRPC client.
- `chat/`: the Solid chat session and the chat connection that carries it over the rpc socket.
- `settings/`: settings queries.
- `plugin/`: `Conciv.make` and its `ConcivClient`, the one client every reader uses (the widget UI, the plugin host and plugins as `ctx.client`, the engine's server list, the cli): the contract's groups over the plain contract client (`EngineClient`, `connection/rpc-client.ts`), typed plugin rpc (`client.rpc(definition)`, a `PluginClient`), and the shared event stream, plus `ServerRef`/`Servers`. Exported from the main entry `@conciv/client`; browser and engine both use it, and it imports nothing from a backend package.
- `magic-link.ts` (the `./magic-link` entry, importing only `@conciv/protocol/magic-link`): `consumeMagicLinkCode()` reads `#conciv_otp=` from the page URL and removes it at once, as devframe's `consumeOtpFromUrl` does: reading and the history replace each sit in a try/catch, and an empty code counts as none. Unlike devframe it passes the history state without Next's `__NA` key (`stateForNextRouterSync`) and with every other key, so Next syncs its router to the stripped URL instead of writing the code back on its next server refresh.
- The src root holds the entry files only, one per `package.json` export.

## Invariants

- `overRpc` (`chat/chat-connection.ts`): one TanStack AI `rpcStream` adapter; a turn is `rpc.chat.send`, carrying the `model` and `effort` the send's body holds, and `joinRun` is `rpc.chat.join`, and the rpc retry resubscribes a dropped stream from its last event id; a resume the engine refuses with `UNAUTHORIZED` (the run's stream was cut by a revoke or logout) waits until the api base's trust is `trusted` again and resumes, while a turn refused before its stream began fails as before
- `send` (`chat/chat-connection.ts`): for ChatMessages sends only the last turn from the last user message
- `announcedRuns` (`chat/chat-connection.ts`): stops at the first announcement read after its scope aborts, so a closed chat never drains a backlog of announcements into hydrate calls; joins a pushed run only when `sessionRunEvent.parse` succeeds and `options.joinsRun(runId)` is true
- `finishedOnItsLifecycle` (`chat/chat-connection.ts`): a joined run (announced, or `joinRun`) that reports its own `aborted` run lifecycle (a stopped run, which has no `RUN_FINISHED`/`RUN_ERROR`) is closed with a `RUN_FINISHED` for that run, so a client that joined it stops generating; a completed or failed run ends on its own `RUN_FINISHED`/`RUN_ERROR`, which the server sends after the lifecycle
- `merged` (`chat/chat-connection.ts`): aborts all sources when any finishes
- `sessionEvents`, `joinRun`, `send` (`chat/chat-connection.ts`): no retry of their own. `chat.events`, `chat.join` and `chat.send` reopen through the engine connection's one `RetryLinkPlugin` path (`retryDelay`/`streamRetriable` in `connection/engine-connection.ts`): after a drop once the socket is open again (the machine's `reconnectDelay` back-off), resuming from `lastEventId`; a stream refused with `UNAUTHORIZED` reopens once the trust is `trusted` again
- `SharedEvents.make` (`plugin/shared-events.ts`): one event subscription shared by every reader; each (re)open starts with `server.connected`, which a reader that joins late also gets, its cue to resync; a reader 4096 events behind is failed
- `received` (`plugin/client.ts`): the shared stream's feed is one `event.subscribe` call; it has no reopen loop of its own. Over the engine socket, oRPC's `RetryLinkPlugin` (`connection/engine-connection.ts`) reopens it after a drop once the socket is open again, so every reader sees a fresh `server.connected`; an `event.subscribe` the engine ends cleanly is treated as a dropped socket (the machine's `stream-ended`: the socket is closed and reopened on the machine's back-off, `reconnectMinDelayMs` to `reconnectMaxDelayMs`, reset after `MIN_UPTIME` of uptime) and then reopened the same way; a subscribe refused with `UNAUTHORIZED` is retried once the connection's trust is `trusted` again (`trustedAgain`, the same wait the chat streams use). The status (`ClientConnectionStatus`) is `connected` on `server.connected`, `reconnecting` on a retry (`connecting` on a retry after a login refusal), `connecting` when the last reader leaves. Over plain fetch (`makeRpcClient`, one-shot cli calls) nothing reopens the stream
- The stall watch (`connection/engine-connection.ts`): while at least one streaming call is open, a socket that delivers no frame for `idleTimeoutMs` (45 s by default, the engine's heartbeat comes every 15 s) is dropped and opened again (the machine's `stalled` event); every streaming call then reopens through the retry plugin
- A socket the engine closes with 1001 (going away: a graceful stop, `closeLiveSockets` in `@conciv/serve`) is not retried (`engine-connection-machine.ts:close`): the connection goes offline and opens again on Retry (`reset`), or when TanStack's `focusManager` reports the page shown again; a reload starts a new connection. Any other close keeps the back-off
- The trust frame (`connection/engine-connection.ts`): sent first on every socket open, `{type: 'conciv:trust', token?, page?}`, with no `token` key at all when the connection holds none (the machine's `send-trust-frame` carries `string | undefined` and the frame schema makes it optional, so no empty string stands in for an absent token), with `page` the whole `BrowserTab` (`id, url, title, focused, visible`) read at send time from the `page` source `makeEngineConnection` was made with (`EngineConnectionSetup`). A connection has its page for its whole life: there is no verb for attaching one later and none for releasing it, so a page cannot outlive its socket. A connection made with a page asks for its socket at once, because registering that page is what it is for; a connection made without one stays closed until a call or a trust check needs it. A source that throws is logged and the frame goes without a page, so the handshake still completes. The engine shows that page while the socket is trusted, and lists it as a page to authorize while it is not
- `makeEngineRpcClient(connection, from)` (`connection/rpc-client.ts`), `from: {session?}` (default `{}`): every call carries the session `from.session()` names in its oRPC client context (`concivSessionId`), and `callHeaders` (`connection/engine-connection.ts`) sends it as the `x-conciv-session-id` header when set. A call's page is the page its socket presents, never a header
- `callHeaders` is the one codec from a call's client context to headers, for the socket and for fetch: `concivSessionId`, `concivBrowserTab`, and an outside caller's `concivOrigin` (`'hub'`, `x-conciv-origin`), `concivClient` (`x-conciv-client`) and `concivHarnessSessionId` (`x-conciv-harness-session-id`). `makeRpcClient(apiBase, {token, headers, context})` sends its static headers (the contract version and any given) plus `callHeaders` of each call's context, over `context` as the default for every call
- `trustedAgain(trust, signal, ready?)` (`connection/engine-connection.ts`): resolves once the trust status satisfies `ready` (`trusted` by default) or the signal aborts
- `registerReachabilitySource` (`connection/reachability.ts`): restores the default onlineManager listener on the last release

## Side Effects

- `close` (`chat/chat-connection.ts`): aborts every stream the connection opened
- `hydrate` (`chat/chat-connection.ts`): the `rpc.chat.hydrate` RPC
- `setupEngineReachability` (`connection/reachability.ts`): feeds the connection's reachability into onlineManager, which keeps its own window online/offline listeners
- `useChatSession` (`index.ts`): calls `rpc.chat.stop` and `rpc.chat.permissionDecision`

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/client` from the repo root (turbo builds the package and its dependencies first)
- Typecheck and lint: `cd packages/client && pnpm typecheck`, then `pnpm lint` at the repo root
