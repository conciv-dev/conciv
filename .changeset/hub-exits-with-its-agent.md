---
'@conciv/cli': patch
---

The MCP hub (`conciv mcp serve`) now stops when the agent that started it is gone, instead of idling forever. End of input was its only shutdown trigger, and no end arrives when a sibling process the agent spawned inherited the write end of the hub's stdin, so a killed agent left the hub orphaned and holding its memory. It now stops whenever its stdio connection closes — end of input, a closed input stream, or a write that no longer reaches the agent (`EPIPE`) — on `SIGTERM`, `SIGINT` and `SIGHUP`, and when it is reparented away from the agent that started it.
