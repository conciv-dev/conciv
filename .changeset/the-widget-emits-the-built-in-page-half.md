---
'@conciv/backend-plugin-api': patch
'@conciv/app': patch
'@conciv/types': patch
---

The widget's own build emits the halves of the built-in page plugin, instead of copying them out of that plugin's
`dist`. `experimental()` takes `halvesFor`, the path of an engine definition whose page halves this build should emit
although the definition is not in its own graph, and `halves: false` for the build that owns the definition and only
needs its `hooks` lifted out. A borrowed definition emits the page halves only: the bundler half runs inside the
bundler and belongs beside the definition that declared it.
