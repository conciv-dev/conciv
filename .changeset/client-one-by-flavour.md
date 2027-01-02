---
'@conciv/client': patch
'@conciv/app': patch
---

`@conciv/client` now ships one client in three flavours, one entry each: `.` and `./promise` carry the base
TypeScript surface over the oRPC contract, `./solid` carries the Solid layer and the single patched TanStack
Query copy the widget and every plugin share, and `./effect` carries the Effect-typed rpc types only. `./chat`
is gone: its chat-session pieces are on `./solid` and its stream pieces on `.`. TanStack Query, the chat
session and engine reachability are imported from `@conciv/client/solid`, and plugins may require that entry
too. The engine connection is now one retry loop with one lifetime instead of a socket state machine, so a
socket that reaches `closed` and a graceful 1001 close can no longer park a call or the connection forever; a
named trust reducer survives as the connection's only state. The client imports no logger of its own and
takes an optional `evlog` `Log` instead, which the widget hands in.
