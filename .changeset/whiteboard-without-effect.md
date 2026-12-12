---
'@conciv/plugin-whiteboard': patch
---

The whiteboard's browser part runs without Effect: its change feed, pending drain, live cursors and comment composing are plain async work tied to the plugin's lifetime, and it logs through the widget's logger.
