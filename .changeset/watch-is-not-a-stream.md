---
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-tanstack': patch
'@conciv/app': patch
---

`ReactTree.watch` no longer hands a plugin's browser part an Effect `Stream`. It takes the value callback beside the match and returns the function that stops it, so a Solid consumer holds the watched value in a signal and stops the watch in `onCleanup`, with no runtime, scope or `SubscriptionRef` in the window. What it watches is unchanged: the callback takes the current value first, then only when it changes, and `null` while nothing matches.
