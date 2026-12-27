---
'@conciv/plugin-recorder': patch
---

The recorder's browser part runs as plain Solid instead of Effect, and the plugin no longer makes a second
runtime in the page. Boot, the capture session, the flusher, the hidden-page pause, the replay player and the
panel keep the state machines they had and take one plain driver beside them: a Solid signal holds the
state, a dispatch runs the machine, and the effects the machine returns are performed under the Solid owner
that created the driver, so every timer, listener and observer the recorder opens is released with the part of
the panel that opened it. Each of those comes from the Solid primitives the rest of the widget already uses,
so the replay watches its container's size and waits to be put on the page through the same two primitives as
every other part of the app rather than its own observer and frame loop; a replay whose panel is hidden when
the recording arrives is now built when the panel is shown, at the size it will really have, instead of
immediately at a fallback size. The engine half of the plugin still runs on Effect. The recorder records,
replays, flushes, pauses on a hidden page and exports video as it did before, with one difference in how a
refused flush is retried.

Nothing in the page now keeps a second copy of something another part of it already answers. The panel holds
the mounted replay player rather than a copy of whether the replay is live, and reads whether it is live from
the player's own machine, so the machine no longer announces it; the replay's timeline reads its position from
the rrweb player instead of counting it alongside; the read that catches a replay up asks the player machine
for the cursor instead of tracking its own. The capture session releases its pending settings read, and tells
the flusher the page is no longer live, when its machine says the session detached, rather than beside it on
teardown.

A chunk of recorded events that the engine refuses used to be retried three times with a growing delay and then
dropped from that attempt. It is now put back at the head of the queue and sent again on the next flush, every
200 milliseconds while the panel is open and every five seconds while it is not, for as long as the engine
keeps refusing. A capture is therefore no longer given up on, and the queue's existing eight-megabyte ceiling
is what bounds how much of it is held while the engine is unreachable.

A live replay reads the newest events whenever the engine says there are some, and that read is retried on the
same curve it always was, one second doubling up to thirty, for as long as it keeps failing. It is TanStack
Query that retries it now rather than the recorder, so a replay that is closed while a read is failing stops
retrying at once, and the cursor still only moves forward on a read that succeeded. Closing a replay while a
read is in flight is reported as the cancellation it is and no longer logged as a failed read. The replay's
subscription to new events is reconnected and resumed by the engine connection, as before.
