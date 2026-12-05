---
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
---

`logs.tail` takes the same CEL `where` as `logs.query`, compiled once per tail and checked against each new event, and refuses an invalid one with `LOGS_WHERE` as the query does.
