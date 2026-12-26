---
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/backend-plugin-api': patch
'@conciv/client': patch
'@conciv/protocol': patch
---

Plugin RPC methods can declare a GET path. The engine mounts it under `/plugins/<encoded RPC id>`, and the typed client can call the method or format its URL locally with `.url(input)`.
