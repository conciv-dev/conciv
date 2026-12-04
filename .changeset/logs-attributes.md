---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
---

`logs.attributes` lists what the stored logs can be filtered on: with no `key`, the fields and `data.` keys present in the rows a CEL `where` keeps, with their counts; with a `key`, its top values and their counts. Ties sort by count, then value.
