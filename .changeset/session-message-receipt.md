---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
'@conciv/backend-defaults': patch
'@conciv/client': patch
'@conciv/types': patch
'@conciv/protocol': patch
---

The engine emits `conciv.message-received` on the chat stream once the user message is in the transcript.
If the receipt goes missing, `ChatSession` checks the transcript before returning the message. Reloading
the same tab can recover an interrupted send ahead of any new draft. A later run error leaves a delivered
question in the conversation.

A same-page refusal returns the original files even when the stored copy could not keep them.
Embedders need `ChatSession` for recovery across reloads.
