---
'@conciv/app': patch
---

A turn's key is the id of the message that opened it, carried forward when the engine replaces that message, instead of being decided by comparing the turn's position with the previous turn's. Older history paged in at the start no longer re-decides every turn's identity.
