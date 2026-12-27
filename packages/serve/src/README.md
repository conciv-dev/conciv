# serve/src

## Overview

A wrapper over `@hono/node-server`'s `serve()` that listens with WebSocket support and closes live sockets gracefully on shutdown, and the oRPC transport (HTTP middleware and WebSocket route) the engine serves its router over.

## Invariants

- `serveHono` returns `{server, port}` once listening. Its scope owns shutdown. The defaults are port 0, `WS_MAX_PAYLOAD_BYTES` and a 2000 ms grace period.
- `rpc.ts` (the `./rpc` export) - `RPC_PREFIX` is `/rpc`, the socket path is `RPC_WS_PATH` from `@conciv/types/rpc-types`; both transports give each call `RpcContext.replied`: `rpcFetchMiddleware` from the node response (`c.env.outgoing`) `close` and its `writableFinished` (absent when the request has no node response), `rpcWebsocketRoute` per request frame, true once oRPC settled that frame without error.
- `index.ts:serveHono` - binds `127.0.0.1` only.
- `index.ts:serveHono` - passes `overrideGlobalObjects: false`, so the host's global `Request` and `Response` are not replaced.
- When a requested nonzero port is occupied, `serveHono` preserves the original `Error` with top-level `code: "EADDRINUSE"`. Exact-port callers scan a range by checking that code. The engine uses `isAddressInUse` to retry preferred and saved ports. Other bind errors, including failure to allocate an ephemeral port, carry `serve.LISTEN_FAILED` with the original cause.
- A failed bind closes the partially created server before the next attempt. Closing the HTTP server closes its WebSocket server through the Hono adapter.
- `rpc.ts:rpcHandlerOptions` - refuses a call with `UNAUTHORIZED` when the context's `socket` trust does not allow its path; merges the request headers over the context headers (a socket's context starts with its upgrade request's `user-agent`) and sets `clientVersion` from `x-conciv-version` when it is a semver string (zod; anything else leaves it unset), for the HTTP and the websocket handler alike
- `rpc.ts:rpcHandlerOptions` - a call's signal ends with an `AbortError` (`DOMException`, the message of the transport's reason) when its client lets it go (a fetch aborted, a page closed or reloaded: `@hono/node-server` aborts with a plain string), so a procedure that ends on it rejects with an abort error and the evlog plugin (`rpcEventsPlugin` of `@internal/log/server`) by its own default logs it at `info`, with `abort.reason` `AbortError: <reason>` and the status oRPC answers an unexpected error with (500); a socket revocation keeps its own reason and is not an abort
- `index.ts:closeLiveSockets` - closes sockets with code 1001 (`server shutting down`) and terminates any still open after `gracefulCloseMs`.
- `index.ts:closeServer` - one `gracefulCloseMs` budget covers the whole graceful close: it stops the listener, closes the live sockets, closes the idle keep-alive connections, then waits for the HTTP server to go idle (a response still being written finishes) and only then calls `closeAllConnections`, so a reply written as the engine stops reaches its caller.

## Side Effects

- `index.ts:serveHono` - binds a TCP port and creates a `ws` `WebSocketServer` in `noServer` mode.
- `index.ts:closeServer` - closes the HTTP server and calls `closeAllConnections` when available.
- `rpc.ts:rpcWebsocketRoute` - closes the socket with 1011 on a rejected frame; a `{type: 'conciv:trust', token, page?}` frame never reaches oRPC, it goes, parsed, to the optional per-connection `gate` (dropped when there is none); when the gate closes the socket (a revoke), every open event-iterator call on it first fails with `UNAUTHORIZED`, every call's `signal` on that socket is aborted at the same moment (each request's signal is joined with the socket's revocation), so the procedure behind a stream ends even when it is waiting for its next item, and the close waits until those error frames are sent; an event-iterator call is no longer pulled once the socket holds more than `MAX_UNSENT_BYTES` (8 MiB) it has not sent yet: it fails with `SLOW_CONSUMER` instead of the engine buffering for a reader that stopped reading
