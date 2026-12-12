---
'@conciv/frontend-plugin-api': minor
'@conciv/app': patch
---

`page.react.watch` returns a Solid accessor that follows the matched value for as long as the caller's owner lives, in place of an Effect stream. The widget's plugin host runs without Effect and mounts as one provider in the widget tree, drawing its own plugin overlays and panel keys.
