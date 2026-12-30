---
'@conciv/app': patch
---

The thread hands its scroll to the virtualizer: following a new turn, holding the reader's place across an older page and keeping a streaming reply pinned are virtual-core's own `followOnAppend` and `scrollEndThreshold`, and a row that changes size no longer moves a reader who is scrolling up.
