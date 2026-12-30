---
'@conciv/ui-kit-chat': patch
---

The composer no longer swallows a message. The box empties the moment you press send, so anything typed during a
slow upload is a new draft and is kept whole, even when it starts with the text that just went out; if the upload
or the send fails, the unsent message comes back once, in front of it. An attachment you remove while it is still
uploading stays out of that message and out of the box, whether the upload then fails or succeeds: the removal is
your edit and it wins over the send it arrived during.

A message still on its way is also kept where a closed page cannot take it with it. The saved draft now carries the
message in flight beside the box's own text, so a reload after the tab dies mid-upload finds that message waiting in
front of whatever was typed after it, with its attachment, exactly as a failed send leaves it. A delivery that
succeeds takes the saved copy with it, so nothing comes back twice.

The saved copy is let go the moment the message leaves the box, not when the answer is finished. Reloading in the
middle of a long answer no longer puts the question back in the box as an unsent draft while the agent is already
answering it; only a message the box is still holding is kept, and a send that fails after it left still comes back
once, from the box's own text.
