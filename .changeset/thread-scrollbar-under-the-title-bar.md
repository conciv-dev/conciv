---
'@conciv/app': patch
---

The thread's scrollbar starts where the title bar ends. The thread spans the whole panel so a turn can scroll under the folding bar, and the mask that hides the content there cannot hide a scrollbar, so the track ran up behind the bar and the thumb slid out of sight under it. The thread's top inset is now a transparent border, which the scrollbar sits inside, read from the bar's own edge so the track begins where the bar ends and rises with it as it folds.
