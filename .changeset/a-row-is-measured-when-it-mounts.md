---
'@conciv/ui-kit-chat': patch
---

A thread row is measured when it mounts rather than a microtask later. A row's answer column is
empty for part of the time its markdown renderer is still loading, and the deferred measurement
landed in that window: a row that draws 280px was recorded as the 36px of chrome left around an
empty column, and the thread moved the reader's scroll by the difference both times.
