---
'@conciv/ui-kit-chat': patch
---

A thread watches its root for the viewport leaving the document through `@zag-js/dom-query`'s shared mutation observer, so several threads on one page share one native observer per root instead of each keeping its own, and a listener that throws no longer stops the others from being called.
