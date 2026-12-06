---
'@conciv/app': patch
'@conciv/plugin-tanstack': patch
---

The strip above the composer no longer shows a scrollbar when its content fits on one row: a composer pill's touch area now ends at the edge of its row instead of reaching 2px past the strip. The TanStack inspector status takes its baseline from its text rather than its logo, so it sits on the same line as the other status texts and the pills.
