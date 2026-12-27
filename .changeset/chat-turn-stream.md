---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/client': patch
---

Run chat turns on TanStack AI Effect. Stopping a turn preserves completed tool results and marks unanswered calls as cancelled in the live reply and saved transcript. Stopping before admission rejects the send with `MESSAGE_WITHDRAWN` so the composer can restore the message.
