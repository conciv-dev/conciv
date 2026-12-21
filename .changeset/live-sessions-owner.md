---
'@conciv/app': patch
---

The widget sends no session header. Only one engine procedure acts on behalf of a session, and its caller is the CLI, which names its own, so no widget call carries one and nothing writes into a holder from below. A plugin that calls `ctx.client.registry.invoke` itself is affected: the engine reads the session for that call from the header and nothing in the call's input can name it, so a plugin that used to inherit the chat on screen now gets `BAD_REQUEST` asking it to resolve a session and send one. No shipped plugin makes that call.

The session the widget acts on now has a single reader, shared by the root route and the plugin host apis, and it reads what the router decided rather than the address: it answers for the quick terminal only while `/quick` is matched, with that route's validated `focus` and the panes its `beforeLoad` kept, so a `panes` search left on another route no longer holds a chat open, a negative `focus` reads as the first pane, and a pane list ending in a deleted session never names it. The live-sessions registry reads the rpc client, the engine connection, the query client, the announcer, the notices and that session from the providers that own them instead of a bag the root route filled for it.
