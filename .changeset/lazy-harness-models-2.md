---
'@conciv/backend-defaults': patch
---

The engine no longer lists every harness's models when it starts: a harness CLI is started to list its models only when something asks for them (the model picker), so unused harnesses cost nothing at engine start.
