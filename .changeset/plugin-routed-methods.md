---
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/backend-plugin-api': patch
'@conciv/client': patch
'@conciv/protocol': patch
---

Plugin RPC methods can declare GET routes. The typed browser client can call them directly or request a short-lived signed URL for a browser to fetch.
