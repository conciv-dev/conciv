---
'@conciv/ui-kit-chat': patch
---

Resizing the chat panel no longer re-measures every turn on each frame of the drag. Turns on screen still get their new heights from the virtualizer, and the estimates for the other turns already follow the width.
