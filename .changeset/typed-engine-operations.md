---
'@conciv/home': patch
'@conciv/harness': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/errors': patch
'@conciv/serve': patch
---

Run serveHono in an Effect scope that closes the server on exit. Return Effects from the npm package helpers. Report rejected engine operations through the Effect error channel with their original cause and the failed step.
