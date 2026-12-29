---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

A wheel with the pointer over the thread's scrollbar scrolls the thread again: the track forwards it to the scrollport, by the same pixel reading the thread uses for its own wheels, instead of landing on an overlay nothing can scroll.
