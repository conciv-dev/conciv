---
'@conciv/ui-kit-chat': patch
---

Trace rows are spaced by one gap instead of touching: the next row's hover background no longer sits flush against an opened row's output or card above it, rows keep their size, and the rail runs unbroken through the gaps, also across stacked outside-agent calls. In a thread, one hover highlight now glides from row to row under the mouse or keyboard focus, across traces, nested traces and turns, instead of each row fading its own background in and out; with reduced motion it moves without gliding.
