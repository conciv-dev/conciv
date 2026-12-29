---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

Grabbing the thread's scrollbar takes the scroll: the thumb and its track are read as the scrollport's own surface, so a drag cancels a glide in flight, marks the reader as having taken over, and holds the thread off following the end while the pointer is down — a reply streaming in no longer snaps a thumb dragged near the end back to the bottom.
