---
'@conciv/ui-kit-chat': patch
---

The composer no longer swallows a message. The box empties the moment you press send, so anything typed during a
slow upload is a new draft and is kept whole, even when it starts with the text that just went out; if the upload
or the send fails, the unsent message comes back once, in front of it. An attachment you remove while it is still
uploading stays removed when that upload then fails, instead of returning to the box and going out on the retry.
