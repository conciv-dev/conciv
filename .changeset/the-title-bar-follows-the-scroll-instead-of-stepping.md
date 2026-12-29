---
'@conciv/app': patch
---

The title bar now glides as the thread scrolls instead of jumping between a handful of values. Scroll-driven folding wrote the fold raw, once per scroll event, and the bar's whole travel is only the height it loses, so a coarse wheel finished the fold in two or three events and the bar looked like it ran at a few frames a second. The fold carries a short linear transition while it tracks the scroll and keeps the longer eased one for the folds the bar decides on its own, and nothing cancels a running fold any more.
