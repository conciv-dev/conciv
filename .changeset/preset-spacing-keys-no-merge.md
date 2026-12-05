---
'@conciv/app': patch
---

The trace row's status glyph column, the running tool's ring and its dot, and the tool error card's icon slot get their
set widths again: a theme spacing key now declares its `--spacing-<key>` variable. Rules with the same declarations are
no longer merged into one selector list, so the minifier no longer wraps them in `:is()` and raises their specificity
(a plain `[background:transparent]` beat a row's hover background).
