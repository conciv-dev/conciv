---
'@conciv/plugin-recorder': patch
---

The recorder's browser part runs without an Effect runtime: page capture, uploads, the panel and the replay player use plain timers, promises and the plugin's lifetime.
