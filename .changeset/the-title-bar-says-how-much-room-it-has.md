---
'@conciv/app': patch
---

The title bar states what it is doing and how much room it has: its row carries `data-state` with the fold state it rests in or moves through, and `data-room` with `roomy`, `snug` or `tight`, the three widths at which it keeps a different set of parts. Both are readable from CSS and from a test, so what the row does with its room no longer has to be measured off the screen. No visual change.
