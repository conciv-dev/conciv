---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

The thread keeps its own top padding under an overlaid title bar: the bar now contributes
`--thread-inset-block-start` instead of overwriting the scrollport's `padding-block-start`, so the
first message no longer sits flush against the bar's bottom edge.
