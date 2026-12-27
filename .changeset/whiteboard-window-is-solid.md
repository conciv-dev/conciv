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

Two hand-written retry loops are gone, because the engine connection already retries and resumes an rpc: the cursor
feed and the change feed each sat on top of that with a second loop of their own. The change feed's catch-up read keeps
a retry, TanStack Query's, with the same jittered backoff as before. One consequence is worth knowing: a structured
error raised by the engine itself, as opposed to a lost connection, is no longer retried once a second forever. The
cursor feed stops following until the canvas is reopened, and the log says so.

A cancelled catch-up read is no longer reported as a failed one. Closing the canvas cancels the read in flight and the
rpc's own cancellation is left intact; only a genuine read failure is wrapped with its cause. Each read is now cached
under the question it asks — the room and the cursor — rather than under a per-attempt key, so asking the same
question twice joins the request already in flight instead of racing it. The rows a table loads and re-reads are
cancelled with the collection rather than loaded and discarded.

Publishing a draft no longer loses track of the rest of the batch when one element fails to save: every element is
awaited, and the failure names the elements that did not land.
