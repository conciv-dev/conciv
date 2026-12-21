---
'@conciv/app': patch
---

Starting a new session from the popped-out chat now brings the panel back showing. The pop-out's route strips `open` from the address, and the pane's own "new session" and deleted-session replacement navigated to the panel without it, so the chat arrived on a panel that stayed hidden. Both now carry `open: true`, as every other way back from the pop-out already did.
