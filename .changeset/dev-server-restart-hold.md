---
'@conciv/client': patch
'@conciv/types': patch
'@conciv/unplugin': patch
---

The widget no longer reconnects to the engine while Vite restarts in process: the Vite widget module reports Vite's HMR socket as a `conciv:dev-server-changed` window event, and the engine connection holds its retries while the dev server is down, so the page Vite is about to reload logs no refused WebSocket on the engine port.
