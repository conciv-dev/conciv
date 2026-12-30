---
'@conciv/ui-kit-chat': patch
---

The composer no longer wipes what you typed while a message is on its way. The box now empties the moment you
press send, so anything typed during a slow upload is a new draft and is kept whole; if the upload or the send
fails, the unsent message comes back in front of it.
