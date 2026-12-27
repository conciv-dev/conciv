---
'@conciv/ui-kit-chat': patch
---

A thread keeps the reader where they are when a row above them changes size. A row the reader has scrolled past can still straddle the viewport's top edge by a few pixels, and the virtualizer skipped compensating every re-measured straddling row, so expanding such a row carried the reader down by its whole growth. The skip is now scoped to the last turn, whose growth is the stream appending below the reader.
