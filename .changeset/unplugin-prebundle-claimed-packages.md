---
'@conciv/unplugin': patch
---

The Vite plugin pre-bundles the packages a conciv plugin's bundler part resolves in the client's first dependency optimizer run, so a cold dev server no longer re-optimizes and reloads the page when the browser first imports one.
