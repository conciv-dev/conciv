---
'@conciv/unplugin': patch
---

The Vite plugin warms up the widget's lazy chunk only after the dev server's startup crawl has finished, instead of in `server.warmup`. In a TanStack Start host, its server-function transform matched `.handler(` in that chunk and loaded the chunk's imports through Vite while the dependency optimizer waited for the crawl, so the dev server never answered the page.
