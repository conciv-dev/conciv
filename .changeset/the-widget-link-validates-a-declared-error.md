---
'@conciv/client': patch
'@conciv/app': patch
---

The widget's socket link now validates what the engine sends against the contract. `ResponseValidationLinkPlugin` was
installed on the one-shot fetch client only, so on the widget's own link nothing reconciled a thrown `ORPCError`
against the procedure's declared error map and nothing checked the error's `data`. The widget read that data by
re-parsing it against a copy of the schema in its own shell. The link carries the plugin now, so a declared error
arrives reconciled with its `data` validated, and the shell reads the fix off a value the link already checked.
