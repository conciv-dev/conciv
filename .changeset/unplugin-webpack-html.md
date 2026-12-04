---
'@conciv/unplugin': patch
---

In a webpack or rspack dev build, conciv's plugin hooks now claim script modules only, so an html-webpack-plugin `template` such as `index.html` keeps its own loader and builds.
