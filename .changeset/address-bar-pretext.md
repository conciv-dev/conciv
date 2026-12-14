---
'@conciv/app': patch
---

The address bar measures its folded label with Pretext instead of watching the label with a ResizeObserver, so moving the widget no longer logs `ResizeObserver loop completed with undelivered notifications.`
