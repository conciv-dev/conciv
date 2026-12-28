---
'@conciv/plugin-recorder': patch
---

A snapshot asked for while the capture is paused no longer throws. The page hides, the capture session pauses and
rrweb stops, but the page still held a snapshot function wired straight to the stopped recorder, so the next
`{type: 'snapshot'}` control called `takeFullSnapshot` on it and raised `please take full snapshot after start
recording`. The request now goes through the capture session, whose machine already knows whether recording is
live: it takes the snapshot while capturing and logs the snapshot it could not take otherwise, the same way a
snapshot asked for while no capture is open is logged.

`recording_start` no longer acknowledges on any append. It waited for the tab's ring to grow past the cursor it
read when the capture started, and the flush queue outlives a capture session by design, so events a previous
session had failed to send could satisfy the wait and return a captureId over a window that held no snapshot at
all. It now waits for a full snapshot appended after that cursor, which is the event the recording window needs to
render, and its tool description says so.
