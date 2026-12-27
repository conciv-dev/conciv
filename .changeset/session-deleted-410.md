---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/errors': patch
'@conciv/app': patch
---

Picking a model on a deleted session, or compacting one, is refused with `DELETED` (status 410, "the session was deleted"), the same answer a send to that session already gave, instead of `NOT_FOUND` (404), which said no such session exists. An id that never existed still answers `NOT_FOUND`. In the widget, both refusals read `This session no longer exists.` as before.
