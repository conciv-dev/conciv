---
'@conciv/plugin-recorder': patch
---

The recorder's browser part runs as plain Solid instead of Effect, and the plugin no longer makes a second
runtime in the page. Boot, the capture session, the flusher, the hidden-page pause, the replay player and the
panel keep exactly the state machines they had and take one plain driver beside them: a Solid signal holds the
state, a dispatch runs the machine, and the effects the machine returns are performed under the Solid owner
that created the driver, so every timer, listener and observer the recorder opens is released with the part of
the panel that opened it. The engine half of the plugin still runs on Effect. The recorder records, replays,
flushes, pauses on a hidden page and exports video as it did before, with two differences in how a failed call
is retried.

A chunk of recorded events that the engine refuses used to be retried three times with a growing delay and then
dropped from that attempt. It is now put back at the head of the queue and sent again on the next flush, every
200 milliseconds while the panel is open and every five seconds while it is not, for as long as the engine
keeps refusing. A capture is therefore no longer given up on, and the queue's existing eight-megabyte ceiling
is what bounds how much of it is held while the engine is unreachable.

A live replay reads the newest events whenever the engine says there are some. That read used to be retried on
its own clock, at most every thirty seconds, when it failed. A read that fails is now logged and left at the
cursor it had, and the next event the engine reports reads from that cursor again, so a replay catches up as
soon as the page is touched again rather than on a timer. The replay's subscription itself is still reconnected
and resumed by the engine connection, and a read that fails no longer ends the replay's following at all,
where a failing subscription still does.
