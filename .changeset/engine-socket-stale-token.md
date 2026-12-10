---
'@conciv/backend-defaults': patch
---

A browser that holds a token the engine no longer trusts (an earlier engine's, as after the dev server restarts) is asked to log in again instead of seeing the engine as unreachable forever. The engine now opens the rpc socket whatever token its upgrade carries; an untrusted one leaves the socket untrusted, serving only the login procedures, as a socket without a token already was.
