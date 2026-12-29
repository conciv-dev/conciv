---
'@conciv/app': patch
---

The session picker and the address bar's suggestions now fit the panel they open in. Both capped themselves at a fixed 384px, so in a short panel — an embedded widget, a small browser window, the docs playground's 341px-tall demo frame — the list ran past the edge and the rows below it could not be reached. Each now caps itself at the smaller of that design height and the room the popover actually has, so the panel always ends inside the frame, its search field and filters stay in view, and the list below them scrolls. On a tall panel nothing changes: the 384px design height still wins.
