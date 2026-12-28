---
'@conciv/app': patch
---

The widget now takes the visibility of the element you mounted it into. Its shadow host reset every
property to its initial value, which turned `visibility` back to `visible` and cut the widget off
from the one property an embedder uses to hide a subtree, so the launcher and the panel kept painting
inside a `visibility: hidden` container. The host inherits that property again; everything else it
resets is untouched.
