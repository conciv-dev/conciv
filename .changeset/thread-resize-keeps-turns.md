---
'@conciv/ui-kit-chat': patch
---

Resizing the chat panel no longer re-measures every turn on each frame of the drag. The thread re-measures once, when the width stops changing.
