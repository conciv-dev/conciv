---
'@conciv/protocol': patch
'@conciv/client': patch
---

Declare `MESSAGE_WITHDRAWN` on `chat.send` so typed clients can distinguish a message taken back before admission from a turn stopped after it started.
