---
'@conciv/backend-plugin-api': patch
---

A comment between a browser entry's `setup` and its comma no longer breaks the build. Cutting the setup out
for the split stepped over whitespace to find the trailing comma, so a comment in between left the comma
behind and the bundle failed to parse — `[PARSE_ERROR] Unexpected token` pointing at the author's own
comment in a module id they never wrote, `plugin-experimental.js?conciv-hooks`. It now steps over comments
as well as whitespace.
