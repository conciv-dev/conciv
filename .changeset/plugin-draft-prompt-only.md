---
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
---

`ctx.layout.draft(prompt)` takes only the prompt: it opens a new draft session in the app's project with the prompt filled in. A plugin no longer names a server or directory.
