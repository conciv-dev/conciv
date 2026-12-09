---
'@conciv/ui-kit-chat': patch
---

Resizing the chat panel no longer rebuilds the thread on every frame of the drag: measured turns keep their heights, nothing unmounts, and the estimates for turns never shown refresh once the width stops changing.
