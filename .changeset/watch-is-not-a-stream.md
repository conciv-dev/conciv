---
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-tanstack': patch
'@conciv/app': patch
---

`ReactTree.watch` no longer hands a plugin's browser part an Effect `Stream`. It takes the value callback beside the match and returns the function that stops it, so a Solid consumer holds the watched value in a signal and stops the watch in `onCleanup`, with no runtime, scope or `SubscriptionRef` in the window. What it walks is unchanged. The `Stream.changes` the old shape ended with is gone rather than reimplemented: `onValue` takes the current match result whenever a commit can have changed it, so the same value can arrive more than once, and `null` while nothing matches. Comparing values is the consumer's, which alone knows whether its `T` is a stable reference.
