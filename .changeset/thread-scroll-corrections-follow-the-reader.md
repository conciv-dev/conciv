---
'@conciv/ui-kit-chat': patch
---

Scrolling up a long chat with Home (or any fast scroll) no longer snaps back when a message above changes height on the way. The thread applied the height correction on top of the scroll position it saw last, which lags a moving scroll by a frame, so it wrote the reader back down and stopped their scroll; it now applies the correction where the reader is.
