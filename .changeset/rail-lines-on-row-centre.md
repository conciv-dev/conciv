---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

Trace rail lines now meet the middle of the row they point at: each tick, the closing elbow, the trace header's line and the lines joining a card to the rail were drawn half a pixel low, and a card's lines a little more at a zoom below 1. A tool row's arguments now sit on the same baseline as its title and target; they keep their smaller size and dim colour.
