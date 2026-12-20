---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
---

Picking a model or effort on a session whose harness is no longer configured is refused at once with `UNKNOWN_HARNESS`, instead of hanging the request. A send with a model to a deleted session is refused before anything is written, so the deleted session keeps its model and effort. Two first sends to one new chat at once both go through and make one session, instead of one failing on the session id.
