---
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/errors': patch
'@conciv/serve': patch
---

Return Effects from serveHono and server shutdown. Report rejected engine operations through the Effect error channel with their original cause and the failed step.
