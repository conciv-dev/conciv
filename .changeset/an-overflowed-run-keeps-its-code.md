---
'@conciv/app': patch
---

A run that fails with a code the chat stream carries is read by that code again. The widget narrowed an error's
`code` to the two throwers it could name, which dropped the third: `@tanstack/ai`'s stream processor builds the run
error from a `RUN_ERROR` chunk and carries the chunk's `code` on it, which is how a context overflow and a deleted
session announce themselves. An overflowed conversation shows the "Compact it to keep going" row and its Compact
button again, and a message sent to a deleted session says so.
