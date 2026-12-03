---
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-tap': patch
'@conciv/ui-kit-system': patch
'@conciv/app': patch
---

The composer's context gains `submit()`, which sends the draft as the form does and resolves when the send is done; it
rejects with `SEND_FAILED` when the attachment upload or the send fails. The rich text editor reports a submit's
pending and failure, so an agent submit waits for the send and fails its step when the send fails.
