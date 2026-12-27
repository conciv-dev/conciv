---
'@conciv/app': patch
---

Unmounting the widget cancels its in-flight queries and settles them before the cache is cleared, so nothing re-arms a collection timer after teardown.
