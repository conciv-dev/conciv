---
'@conciv/app': patch
---

The quick terminal's header stops crowding itself. Its row is spaced by `pad-optical-3.5`, which sets a gap as wide as
its own padding, and that gap applied between every child — including between the pop-out, split and close buttons,
which are meant to read as one cluster. Nearly 89px of a 380px header went to gaps, so at the width a docked panel
actually has there was no room left: the `quick terminal` badge wrapped to two lines inside a pill drawn for one, and
the three buttons were squeezed below their own size. The buttons are now one group, spaced from the rest of the
header but flush with each other, and the badge holds a single line and gives up characters to an ellipsis only once
the header really runs out of room, rather than taking that room from the controls beside it.
