---
'@conciv/ui-kit-chat': patch
'@conciv/errors': patch
'@conciv/app': patch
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

A removal survives the reload too. The saved copy of a message in flight no longer carries an attachment you took
off it, so a tab that dies between your removal and the end of the upload comes back with the message and without
that attachment, the same message the send itself would have carried; and a send lost after the upload finished
puts that message back in the box without it as well.

The saved copy is let go the moment the message leaves the box, not when the answer is finished. Reloading in the
middle of a long answer no longer puts the question back in the box as an unsent draft while the agent is already
answering it; only a message the box is still holding is kept, and a send that fails after it left still comes back
once, from the box's own text.

Nothing the composer refuses goes quiet. A pasted, picked or dropped file no adapter accepts now says why, in the
place the composer already reports a failed send, and the accepted files in the same paste still land; a paste of
five refused images says so once, with the count, instead of five times or not at all. This was worst where it was
most likely: with an agent that takes no images, the paperclip is still there and every screenshot you pasted
vanished into nothing.

The saved draft also says what it could not keep. Its attachment budget exists because a browser's local storage is
about 5 MB, so it belongs there and nowhere else: conciv's own pane keeps your images in a store with no such limit
and no longer drops a 5 MB screenshot from the copy it sends on, which until now left that screenshot off your
other devices without a word. Where the budget does apply, the image that does not fit is named once, not again at
every keystroke, and an image that fits still comes back with the draft after a reload.

An attachment waiting on its upload is charged to that budget once, not twice. The box and the message in flight
hold the same image while it uploads, and the saved copy used to encode it for each of them, so a picture well
inside the budget could be reported as one the draft could not keep even though it was saved and came back. Each
image is now stored once and named only when it is really dropped.

Two large images in one draft no longer take the engine connection down with them. Each image is small enough on
its own to cross the socket, and the copy sent to the engine held every one of them, so two 7 MiB screenshots in
one draft made a frame the engine refuses and the whole widget's connection closed with it, before any send. The
engine copy now takes the images that fit one frame, the bytes of the one it leaves out stay in this browser's
draft store, and that file is named in the same notice as an image the saved draft could not keep.

Files handed to a composer that has not opened yet, and an image that comes back when Stop cancels a queued
message, now report a refusal like any other attachment instead of disappearing.

What you typed survives the pane closing under a running upload. A composer taken off screen while its message is
on its way used to leave that message's text nowhere once the upload failed; the chat it was typed in now keeps it
and shows it again when the composer comes back.
