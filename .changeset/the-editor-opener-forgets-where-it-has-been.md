---
'@conciv/backend-defaults': patch
---

The editor opener forgets where it has been. Each opener kept one entry per distinct file, line and column for the
life of its engine: expiry, a successful launch and a synchronous failure all left the key in place, and the
four-second window only decided whether to skip a launch, so a stream of distinct locations grew the map without
bound. Opening a failed test, editing the file so the failure moves to a new line, running again and opening the new
location added an entry every round, and the engine process is the longest-lived thing in the system.

Entries older than the window are now dropped before a new one is recorded, so the map holds only what was written
inside the window and is bounded by launch rate rather than by locations ever seen. The sweep runs before the launch,
so the bound holds whether that launch succeeds or throws.

A launch that throws no longer records its location. Previously the timestamp was stored first, so a synchronous
failure still suppressed the retry inside the window and the caller was told the editor had opened when nothing had.
