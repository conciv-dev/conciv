---
'@conciv/cli': patch
---

The MCP hub (`conciv mcp serve`) now stops when the agent that started it is gone, instead of idling forever. End of input was its only shutdown trigger, and no end arrives when a sibling process the agent spawned inherited the write end of the hub's stdin, so a killed agent left the hub orphaned and holding its memory. It now also stops on `SIGTERM`, `SIGINT` and `SIGHUP`, and when it is reparented away from the agent that started it. The CLI also leaves for good once a command is done, instead of waiting on a handle nothing will close.
