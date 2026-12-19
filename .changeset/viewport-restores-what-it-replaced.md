---
'@conciv/plugin-viewport': patch
---

The viewport runtime puts back the `window.matchMedia` it replaced: the plugin disposes the runtime when it goes away, which undoes every patch it still holds and takes its page handle off `window`. The real window size it reports comes from accessors captured in a fresh realm, so a page that defines its own `window.innerWidth` no longer becomes the "real device size" the panel shows.
