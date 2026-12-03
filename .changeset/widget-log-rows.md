---
'@conciv/backend-defaults': patch
---

Widget events sent to `logs.write` are stored one row each, with their own fields, instead of being folded into the request's event.
