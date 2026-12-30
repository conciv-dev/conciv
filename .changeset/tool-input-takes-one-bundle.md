---
'@conciv/backend-app-api': patch
---

The tool runtime checks a call's arguments through one bundle rather than three positional parameters, so the
schema and the arguments it belongs to read as two things at every call site.
