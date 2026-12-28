---
'@conciv/app': patch
---

An open chat panel no longer overrules the page that embeds it. The panel's open state declared
`visibility: visible` outright, which beat any `visibility: hidden` an embedder had set on an
ancestor, and because the panel is `position: fixed` it then painted over whatever was really on
screen. It now inherits its visibility, so an embedder that hides the subtree it mounted the widget
into gets a hidden panel, and the open and close transitions — including the panel staying painted
for the full 240ms slide-and-fade out — are unchanged.
