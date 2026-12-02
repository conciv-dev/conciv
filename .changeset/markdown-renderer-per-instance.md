---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

A reply's text always renders: each markdown block now loads the renderer itself, so a block that unmounts while the renderer is still loading no longer leaves every other block on the page empty. The widget's markdown provider keeps the loaded renderer, so later blocks mount at once.
