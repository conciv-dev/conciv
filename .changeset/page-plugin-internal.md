---
'@conciv/protocol': patch
'@conciv/app': patch
'@conciv/backend': patch
'@conciv/plugin-design': patch
'@conciv/plugin-tanstack': patch
---

The page plugin's rpc contract is now `@conciv/protocol/page`: `Definition` and the schemas it uses (the page operations, commands, outcomes, captures, files, grabs and the action queue). A plugin that calls the page imports `Definition` from there. The page plugin itself is a built-in, like the terminal: `@conciv/app` and `@conciv/backend` ship it inside their own builds, and its own package is no longer published. Configure it by its id, `['conciv.page', options]`, for example `plugins: [['conciv.page', {root: '#preview'}]]`.
