---
'@conciv/ui-kit-chat': patch
---

Resizing the chat panel no longer clears and re-measures every turn on each frame of the drag. The virtualizer re-measures the turns on screen as they reflow, and the reader stays on the turn they were reading.
