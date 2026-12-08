---
'@conciv/unplugin': patch
'@conciv/backend-defaults': patch
---

The Vite plugin's engine now runs on the same per-project port Next.js and webpack/rspack pick (`port` if asked, else the port in `.conciv/server.json`, else 24170 plus a hash of the project path), instead of a random free port; when that port is taken it takes a free one and says so. An engine started with no port asked binds a free port.
