---
'@conciv/app': patch
---

A double-click on a docked panel's drag border closes the panel, on every edge, with the docked close motion. On a floating panel a double-click on a resize handle still resets the size, and the phone sheet's grabber still resets the sheet.

Dragging a docked panel's border below the drawer's minimum closes the panel the moment it crosses, and dragging back above it in the same press opens it again. A press released below the minimum leaves the panel closed, and the tab reopens it at the size it had before the press. Arrow keys still stop at the minimum.
