---
'@conciv/unplugin': patch
---

A Vite host that narrows `server.fs.allow` (SvelteKit does) now serves the module workers the widget starts: when a module the dev server serves starts a worker with `new Worker(new URL('./file.js', import.meta.url))`, that one worker file is added to the allow list, as Vite already allows every module it reaches through an import.
