---
'@conciv/ui-kit-chat': patch
---

Trace rows are spaced by one gap instead of touching: the next row's hover background no longer sits flush against an opened row's output or card above it, rows keep their size, and the rail runs unbroken through the gaps, also across stacked outside-agent calls. A row's hover background now appears at once under the pointer and fades out behind it, so moving down a trace the highlight follows the mouse.
