---
'@conciv/plugin-whiteboard': patch
---

The whiteboard's browser half now runs on Solid alone. The canvas, the comments, the pins, the cursor following, the
pending drain and the SVG conversion all behave as before; what changed is underneath. The plugin no longer starts an
Effect runtime in the window, so the whiteboard holds its state in Solid signals, awaits promises, and binds every
listener, timer and in-flight request to the Solid owner that created it. Each of those is now cancelled the moment the
canvas closes, where before a few could outlive it.

The rpc gains `whiteboard.position`, which answers where the change feed's head is. The browser used to ask for that by
calling `since` with `Number.MAX_SAFE_INTEGER` as the cursor, so the engine scanned for changes after a cursor nothing
could follow and returned the head alongside an empty list. `since` now only ever answers "what changed after this
cursor", and its cursor input is always a real cursor.

The change feed's hand-written retry loop is gone, because the engine connection already retries and resumes an rpc,
and its catch-up read keeps a retry of its own, TanStack Query's, with the same jittered backoff as before. One
consequence is worth knowing: a structured error raised by the engine itself, as opposed to a lost connection, is no
longer retried once a second forever.

The cursor feed keeps a loop, because there is one thing the connection cannot undo: a subscriber that falls more than
its event capacity behind is dropped on its own, while the socket stays up. A whiteboard that fell that far behind used
to stop showing cursors until the canvas was reopened. It now follows again a second after its subscriber ends, and the
log names an overflow drop as what it is rather than as a generic stop. Any event that arrives clears the count, and
ten attempts in a row that deliver none end the following with one error in the log. Closing the canvas still ends it
at once.

The pending drain retries a failed removal on its own clock rather than waiting for the collection to change again. A
removal that failed while the board was otherwise idle used to sit untouched, because the only thing that started
another attempt was a fresh sighting of the row, and a recovered connection produces none; an engine commit waiting
for that row to disappear then timed out. The machine now asks for the next attempt itself and the drain makes it a
second later, still within the same bound of three tries. Reaching that bound leaves the row behind with one error in
the log saying so, a sighting that arrives first takes over the attempt instead of adding a second one, and closing
the canvas cancels a waiting retry at once.

A cancelled catch-up read is no longer reported as a failed one. Closing the canvas cancels the read in flight and the
rpc's own cancellation is left intact; only a genuine read failure is wrapped with its cause. Each read is now cached
under the question it asks — the room and the cursor — rather than under a per-attempt key, so asking the same
question twice joins the request already in flight instead of racing it. The rows a table loads and re-reads are
cancelled with the collection rather than loaded and discarded.

Publishing a draft no longer loses track of the rest of the batch when one element fails to save: every element is
awaited, and the failure names the elements that did not land.
