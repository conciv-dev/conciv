---
'@conciv/ui-kit-chat': patch
---

A message's action row now hides only while that message's own turn runs, so a reader can hover an earlier reply and copy it while the next one streams; before, one running turn hid the actions of every message in the thread.

The thread's scroll is one state. `following`, `holding` an offset, `travelling` to the end, or `detached` with the resting state to come back to: the state is the anchor, so nothing can remember a second place to return to. A send and Latest glide rather than cut, a reader who scrolls away is never pulled back by the stream, and a glide that lands short settles into following instead of stranding the thread.
