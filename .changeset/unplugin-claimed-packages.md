---
'@conciv/unplugin': patch
---

A package the app depends on that a conciv plugin's bundler part claims is inlined for Vite's server environments and pre-bundled on the first client optimizer run, so a server render matches the browser and a cold start does not reload the page.
