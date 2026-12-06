---
'@conciv/app': patch
---

A widget mounted with `surface: 'dock'` now fills the element it is mounted in. Its host element was an inline box, so it had no size, and the docked panel spread over the nearest transformed ancestor instead of staying in its element.
