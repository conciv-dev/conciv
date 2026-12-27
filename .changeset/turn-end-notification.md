---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
---

Notify the session when a chat turn fails during shutdown and preserve its recorded outcome if transcript cleanup fails. A withdrawn message raises `MESSAGE_WITHDRAWN` on the open send iterator.
