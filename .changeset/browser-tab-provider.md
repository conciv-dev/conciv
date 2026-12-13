---
'@conciv/app': patch
---

The widget claims its browser tab id inside its own tree: a provider holds the tab lock for as long as the widget is mounted, and the mount no longer claims it first.
