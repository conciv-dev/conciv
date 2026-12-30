---
'@conciv/app': patch
---

The session view strip now keeps the selected tab in sight after the widget's fonts arrive. The reveal measured the tab once, in an effect that runs in the same task as the tab's first render — which is always before a `@font-face` registered at boot can load. Once the faces land, every tab is re-laid out at the real metrics and the tab the widget opened on is pushed back out of the strip, with nothing to correct it, so a runner whose fallback font is narrower than Source Sans 3 showed the opening tab clipped. The reveal now re-runs on the document's `loadingdone`, the same way the address bar and the composer already re-measure text after a late font.
