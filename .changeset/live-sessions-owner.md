---
'@conciv/app': patch
---

The widget sends no session header. Only one engine procedure acts on behalf of a session, and its caller is the CLI, which names its own, so no widget call carries one and nothing writes into a holder from below. The session the widget acts on now has a single reader, shared by the root route and the plugin host apis: a quick-terminal `focus` past the end of `panes` reads as the last pane for a plugin too, as it already did everywhere else. The live-sessions registry reads the rpc client, the engine connection, the query client, the announcer, the notices and that session from the providers that own them instead of a bag the root route filled for it.
