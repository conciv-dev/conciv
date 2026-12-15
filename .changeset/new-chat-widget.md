---
'@conciv/app': patch
---

`/panel` and New session open a new chat at a fresh session id; the first message makes the session, and nothing is created before it. A model or effort pick is kept in the session's local draft and travels with the next message. A pop-out restored while logged out asks for the login first. An address for a session the engine does not have shows "This session doesn't exist" with a New session link. The page opens its browser tab at load, before any chat shows, and gives it the session once one does. The quick terminal opens new panes the same way, and closing one that was never sent deletes nothing.
