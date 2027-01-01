---
'@conciv/backend-defaults': patch
---

The editor opener forgets where it has been. Each opener kept one entry per distinct file, line and column for the
life of its engine: expiry, a successful launch and a failure all left the key in place, and the four-second window
only decided whether to skip a launch, so a stream of distinct locations grew the map without bound. Opening a failed
test, editing the file so the failure moves to a new line, running again and opening the new location added an entry
every round, and the engine process is the longest-lived thing in the system.

Entries older than the window are now dropped before a new one is recorded, so the map holds only what was written
inside the window and is bounded by launch rate rather than by locations ever seen. Measured against the shipped
suppression window: 100,000 distinct locations opened one per second settle at four entries, where previously all
100,000 were retained.

The location is now recorded after the launch rather than before it, which is the order the code should have had.
This changes nothing a user can observe today, because the only launch implementation is asynchronous and the
underlying editor library reports every failure through a callback rather than by throwing.
