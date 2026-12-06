---
'@conciv/app': patch
---

The page plugin no longer logs the widget's own engine requests that finish before the panel opens, such as the `/health` check every new tab makes: `ctx.servers` lists the engine from the start, not only once the shell attaches.
