---
'@conciv/app': patch
---

An address no route matches can no longer report the panel as open. A stale bookmark, restored history holding a retired route, or a host supplying its own history could leave `?open=true` on an address that matched nothing, and the widget read itself as open while the not-found screen showed. The root route's not-found screen now drops `open` on mount, the way the pop-out, the quick terminal and the login screen already do, and the panel's session routes own their own not-found boundary, so a session the engine does not have still shows inside the open panel.
