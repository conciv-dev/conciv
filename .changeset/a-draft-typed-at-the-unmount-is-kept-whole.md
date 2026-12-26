---
'@conciv/app': patch
'@conciv/errors': patch
---

A draft typed in the tick the widget goes away is persisted whole: the draft store keeps its database connection for the page's life instead of closing it at unmount and racing the last write. An image attached to a draft store that is already gone fails with a named error instead of handing back a dead blob URL.
