---
'@conciv/app': patch
---

The page plugin's browser part runs without Effect: page commands, page operations, the cursor simulator and the element inspector use plain promises, timers and abort signals. Behavior is unchanged.
