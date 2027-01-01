---
'@conciv/protocol': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/simulation': patch
---

Move `answerCatalogErrors` from `@conciv/protocol` to `@conciv/backend-app-api/core/rpc-errors` so the browser's shared error schemas no longer import the Effect error handler.
