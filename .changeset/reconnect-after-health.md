---
'@conciv/client': patch
---

After the engine socket fails or closes, the client opens a new socket only once the engine answers its `/health` route over HTTP. While the engine is unreachable it checks `/health` on the reconnect schedule instead of opening sockets, Retry included. In Firefox-based browsers, sockets to an engine that is gone made the next ones wait, so a widget stayed on "conciv couldn't reach the engine" long after the engine was back.
