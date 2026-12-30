---
'@conciv/ui-kit-chat': patch
---

A reply's plain-text placeholder now renders in the same typography as the markdown it stands in
for, so swapping one for the other does not change the row's height. The placeholder inherited the
answer column's 16px/1.625 text while the renderer sets prose at 14px/1.45, which made every reply
row 29px taller until its renderer arrived; the thread recorded the placeholder's height as the
row's own and then moved the reader's scroll by the difference when the markdown landed.
