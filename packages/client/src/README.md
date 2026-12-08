# client/src

## Overview

Source for @conciv/client: one client, `ConcivClient` (`Conciv.make`), over the plain oRPC contract client, oRPC TanStack Query utils, a chat connection that carries every turn on `rpc.chat.send` and every rejoin on `rpc.chat.join` over the browser rpc socket and merges four event sources (its turns' subscription, the session's `rpc.chat.events` stream, the runs that stream announces and the runs handed over to it), and engine reachability tracking wired into TanStack's onlineManager.

## Layout

- `connection/`: the engine socket, its connection machine, trust, reachability and the typed oRPC client.
- `chat/`: the Solid chat session and the chat connection that carries it over the rpc socket.
- `settings/`: settings queries.
- `plugin/`: `Conciv.make` and its `ConcivClient`, the one client every reader uses (the widget UI, the plugin host and plugins as `ctx.client`, the engine's server list, the cli): the contract's groups over the plain contract client (`EngineClient`, `connection/rpc-client.ts`), typed plugin rpc (`client.rpc(definition)`, a `PluginClient`), and the shared event stream, plus `ServerRef`/`Servers`. Exported from the main entry `@conciv/client`; browser and engine both use it, and it imports nothing from a backend package.
- `log/`: `startWidgetLog`, the widget's side of the page's one evlog logger (`startPageLog` and `startWidgetLogger` of `@conciv/errors`, also started by `@conciv/app`'s `createConciv` and the bundler's widget start). That logger is silent, stamps `service: 'conciv-widget'`, and has one drain: evlog's drain pipeline whose transport is `logs.write` (a write that is not answered within 5 s, as evlog's HTTP drain times out, fails). It starts at the page's level and redaction (`error` and off by default) and takes the engine's level and redaction from each `logs.level` value; the client reopens that stream after a dropped connection, so the widget follows the level again when the engine is back. An event the engine cannot take (not signed in yet, unreachable, a failed or timed-out write, a full buffer, or after the widget goes) is handed by the pipeline's `onDropped` to evlog's browser console logger (`evlog/client`), which prints it at the page's level, so the page's console gets conciv's lines only at the page's level and nothing is lost in silence. evlog 2.39's core logger has no runtime level or redaction call (only `initLogger` writes them), so each `logs.level` value starts the same logger again with the same drain.
- `magic-link.ts` (the `./magic-link` entry, importing only `@conciv/protocol/magic-link`): `consumeMagicLinkCode()` reads `#conciv_otp=` from the page URL and removes it at once, as devframe's `consumeOtpFromUrl` does: reading and the history replace each sit in a try/catch, and an empty code counts as none. Unlike devframe it passes the history state without Next's `__NA` key (`stateForNextRouterSync`) and with every other key, so Next syncs its router to the stripped URL instead of writing the code back on its next server refresh.
- The src root holds the entry files only, one per `package.json` export.

## Invariants

- `overRpc` (`chat/chat-connection.ts`): one TanStack AI `rpcStream` adapter; a turn is `rpc.chat.send` and `joinRun` is `rpc.chat.join`, and the rpc retry resubscribes a dropped stream from its last event id; a resume the engine refuses with `UNAUTHORIZED` (the run's stream was cut by a revoke or logout) waits until the api base's trust is `trusted` again and resumes, while a turn refused before its stream began fails as before
- `send` (`chat/chat-connection.ts`): for ChatMessages sends only the last turn from the last user message
- `announcedRuns` (`chat/chat-connection.ts`): stops at the first announcement read after its scope aborts, so a closed chat never drains a backlog of announcements into hydrate calls; joins a pushed run only when `sessionRunEvent.parse` succeeds and `options.joinsRun(runId)` is true
- `finishedOnItsLifecycle` (`chat/chat-connection.ts`): a joined run (announced, or `joinRun`) that reports its own `aborted` run lifecycle (a stopped run, which has no `RUN_FINISHED`/`RUN_ERROR`) is closed with a `RUN_FINISHED` for that run, so a client that joined it stops generating; a completed or failed run ends on its own `RUN_FINISHED`/`RUN_ERROR`, which the server sends after the lifecycle
- `merged` (`chat/chat-connection.ts`): aborts all sources when any finishes
- `sessionEvents`, `joinRun`, `send` (`chat/chat-connection.ts`): no retry of their own. `chat.events`, `chat.join` and `chat.send` reopen through the engine connection's one `RetryLinkPlugin` path (`retryDelay`/`streamRetriable` in `connection/engine-connection.ts`): after a drop once the socket is open again (the machine's `reconnectDelay` back-off), resuming from `lastEventId`; a stream refused with `UNAUTHORIZED` reopens once the trust is `trusted` again
- `SharedEvents.make` (`plugin/shared-events.ts`): one event subscription shared by every reader; each (re)open starts with `server.connected`, which a reader that joins late also gets, its cue to resync; a reader 4096 events behind is failed
- `received` (`plugin/client.ts`): the shared stream's feed is one `event.subscribe` call; it has no reopen loop of its own. Over the engine socket, oRPC's `RetryLinkPlugin` (`connection/engine-connection.ts`) reopens it after a drop once the socket is open again, so every reader sees a fresh `server.connected`; an `event.subscribe` the engine ends cleanly is treated as a dropped socket (the machine's `stream-ended`: the socket is closed and reopened on the machine's back-off, `reconnectMinDelayMs` to `reconnectMaxDelayMs`, reset after `MIN_UPTIME` of uptime) and then reopened the same way; a subscribe refused with `UNAUTHORIZED` is retried once the connection's trust is `trusted` again (`trustedAgain`, the same wait the chat streams use). The status (`ClientConnectionStatus`) is `connected` on `server.connected`, `reconnecting` on a retry (`connecting` on a retry after a login refusal), `connecting` when the last reader leaves. Over plain fetch (`makeRpcClient`, one-shot cli calls) nothing reopens the stream
- The stall watch (`connection/engine-connection.ts`): while at least one streaming call is open, a socket that delivers no frame for `idleTimeoutMs` (45 s by default, the engine's heartbeat comes every 15 s) is dropped and opened again (the machine's `stalled` event); every streaming call then reopens through the retry plugin
- A socket the engine closes with 1001 (going away: a graceful stop, `closeLiveSockets` in `@conciv/serve`) is not retried (`engine-connection-machine.ts:close`): the connection goes offline and opens again on Retry (`reset`), or when TanStack's `focusManager` reports the page shown again; a reload starts a new connection. Any other close keeps the back-off
- The trust frame (`connection/engine-connection.ts`): sent first on every socket open, `{type: 'conciv:trust', token, page}`, with `page` from `makeBrowserEngineConnection`'s `page` option, by default the page's origin and path (no query or hash, so no code or secret in them) and its title, cut to the schema's limits; the engine lists it as a page to authorize while the socket is not trusted
- `trustedAgain(trust, signal, ready?)` (`connection/engine-connection.ts`): resolves once the trust status satisfies `ready` (`trusted` by default) or the signal aborts
- `registerReachabilitySource` (`connection/reachability.ts`): restores the default onlineManager listener on the last release

## Side Effects

- `close` (`chat/chat-connection.ts`): aborts every stream the connection opened
- `hydrate` (`chat/chat-connection.ts`): the `rpc.chat.hydrate` RPC
- `setupEngineReachability` (`connection/reachability.ts`): feeds the connection's reachability into onlineManager, which keeps its own window online/offline listeners
- `useChatSession` (`client.ts`): calls `rpc.chat.stop` and `rpc.chat.permissionDecision`

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/client` from the repo root (turbo builds the package and its dependencies first)
- Typecheck and lint: `cd packages/client && pnpm typecheck`, then `pnpm lint` at the repo root
