---
'@conciv/plugin-whiteboard': patch
---

The whiteboard's browser half now runs on Solid alone. The canvas, the comments, the pins, the cursor following, the
pending drain and the SVG conversion all behave as before; what changed is underneath. The plugin no longer starts an
Effect runtime in the window, so the whiteboard holds its state in Solid signals, awaits promises, and binds every
listener, timer and in-flight request to the Solid owner that created it. Each of those is now cancelled the moment the
canvas closes, where before a few could outlive it.

Two hand-written retry loops are gone, because the engine connection already retries and resumes an rpc: the cursor
feed and the change feed each sat on top of that with a second loop of their own. The change feed's catch-up read keeps
a retry, now TanStack Query's. One consequence is worth knowing: a structured error raised by the engine itself, as
opposed to a lost connection, is no longer retried once a second forever. The cursor feed stops following until the
canvas is reopened, and the log says so.

Publishing a draft no longer loses track of the rest of the batch when one element fails to save: every element is
awaited, and the failure names the elements that did not land.
