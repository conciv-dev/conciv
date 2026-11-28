---
'@conciv/app': patch
---

Settings draws a section once when you pick its tab, and a plugin's row in Settings > Plugins stays the same row while the plugin list loads and refreshes. The selected tab now follows the screen the router shows, and the plugin rows are one list keyed by plugin id, so a plugin switch is no longer replaced just as you click it.
