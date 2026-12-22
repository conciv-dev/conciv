---
'@conciv/app': patch
---

A plugin hiding one of its own tabs no longer reopens a panel the user minimized. The navigation back to the chat was shared by the showing calls and by `layout.hide()` and the unmounted fallback of `layout.close()`, and it always asked for an open panel, so background work finishing in a plugin could pull the panel back up. Hiding now navigates without asking, and the address keeps whatever open state the panel already had.
