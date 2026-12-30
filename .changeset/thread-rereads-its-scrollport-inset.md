---
'@conciv/ui-kit-chat': patch
---

The thread re-reads how far its rows sit below the scroll origin when the scrollport's padding
changes without its size changing. An overlaid title bar swaps its reserve from the wrapper's
padding to the scrollport's own, which leaves the scrollport's content box identical, so a
content-box resize observer never fired and the virtualizer kept mapping rows to the old offset.
