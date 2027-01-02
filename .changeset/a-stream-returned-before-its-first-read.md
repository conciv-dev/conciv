---
'@conciv/client': patch
---

A stream returned before its first read now lets go of its source. Two places in the client acquired work before the
caller had begun iterating, so a consumer that subscribed and then changed its mind left that work running.

A restarted settings feed could be orphaned outright. `mirroredState.follow` reads the first snapshot by hand, and if
an existing listener threw while accepting a newer one, the catch cleared the follower while the stream was already
suspended after its first yield — before `drain` enters the loop that would close it — so nothing returned the
iterator and the peer subscription stayed live. Each restart with a newer snapshot left another. The failed first
notification now returns the stream before propagating the original error, and a failure to close is reported rather
than masking the error the listener raised. Throws from later notifications already closed the iterator through the
drain loop and are unchanged.

The chat connection built its readable eagerly. Merging started all four pumps, and relaying attached its sink or
handover listener, behind a generator the caller had not begun — so a `return()` before the first `next()` completed
without entering the body, leaving those sources running with the caller believing the stream had ended. Both
functions are now async generators that construct the readable on first read and delegate, so a return or throw
before that point acquires nothing. A side effect worth knowing: subscribing to chat events without reading them no
longer buffers.
