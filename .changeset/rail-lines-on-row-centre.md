---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

Trace rail lines now meet the middle of the row they point at: each tick, the closing elbow, the trace header's line and the lines joining a card to the rail were drawn half a pixel low, and a card's lines a little more at a zoom below 1. A tool row's arguments now sit on the same baseline as its title and target; they keep their smaller size and dim colour.

On a screen with exactly two device pixels per CSS pixel, the ticks, the closing elbow and the trace header's line of a whole-pixel-high row are lifted onto the row's middle with a half-pixel `translate`. That lands on a whole device pixel, where the half-pixel offset would have been snapped away, so a 26px tool row's line is no longer drawn half a pixel low on a Retina screen.
