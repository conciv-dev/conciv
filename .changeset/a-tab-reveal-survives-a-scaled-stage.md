---
'@conciv/app': patch
---

Revealing a session view tab now scrolls the strip by the right amount when the widget is embedded
under a CSS transform. The reveal measured how far the tab sat past the strip's edge with
`getBoundingClientRect`, which reports visual pixels, and then handed that number to `scrollBy`,
which consumes the strip's own unscaled layout pixels. Under a half-scale stage a tab overflowing by
100 layout pixels scrolled only 50 and stayed clipped. The distance is converted into the strip's
layout pixels first, and the strip's own `scroll-padding` — already a layout length — is applied
after the conversion rather than mixed into the visual measurement.
