---
'@conciv/types': patch
'@conciv/backend-defaults': patch
'@conciv/cli': patch
'@conciv/harness': patch
---

Conciv's request headers now take the `x-` prefix: `x-conciv-session-id`, `x-conciv-harness-session-id`, `x-conciv-origin` and `x-conciv-client`.
