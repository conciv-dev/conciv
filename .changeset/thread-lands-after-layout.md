---
'@conciv/ui-kit-chat': patch
---

A thread that opens on a long history settles on its last turn instead of parking partway up it. The virtualizer lands on the end whenever its total size changes, but the thread list's height is written a flush later, so that land was computed against the previous layout and stopped short of the end; the last total change got no land afterwards at all, leaving the viewport up to a screenful above the end with the last turn evicted from the window. The list's own box is now observed as well, so the thread lands again on the height that actually landed.
