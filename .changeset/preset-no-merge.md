---
'@conciv/app': patch
---

Rules with the same declarations are no longer merged into one selector list, so the minifier no longer wraps them in
`:is()` and raises their specificity (a plain utility beat a row's hover one).
