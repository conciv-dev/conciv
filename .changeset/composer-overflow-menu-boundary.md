---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

The composer's overflow menu stays inside the chat pane: it takes the pane as its boundary, so it flips above the composer instead of opening past the pane, where the title bar's overlay mask hid it.
