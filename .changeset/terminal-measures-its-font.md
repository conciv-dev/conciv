---
'@conciv/app': patch
---

The Terminal tab lays out its cells in the font it draws: xterm gets the resolved mono font list from the mounted terminal (never a `var()` a canvas cannot read), after the font has loaded, so letters no longer have gaps and rows are no longer cut off. The theme colours resolve from the same mounted element.
