---
'@conciv/ui-kit-system': patch
---

Tooltip layer tracking no longer accumulates a key per tooltip for as long as the widget stays mounted: the provider keeps its layer elements in a `ReactiveMap`, which releases a per-mount key once nothing reads it, where the previous store object kept a signal node for every key ever read.
