---
'@conciv/app': patch
---

Focus now returns from the panel by watching the address instead of being handed back by whoever closed it, so every open captures the element focus came from - a plugin's open included - and no close forgets the return. A navigation that only drops the panel on its way to the quick terminal, the login screen or a pop-out window no longer pulls focus back to the launcher, and an outside click still closes the panel without moving focus.
