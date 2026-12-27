---
'@conciv/app': patch
---

Escape now belongs to the screen on show instead of one switch in the widget's root: the panel closes, settings leave to the view they were opened from, the quick terminal closes to where it was opened, and a popped-out chat comes back inline. An open dialog, popover or tooltip still takes Escape first, and a panel resize in progress still cancels instead.
