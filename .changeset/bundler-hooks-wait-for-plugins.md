---
'@conciv/backend-app-api': patch
---

Plugin bundler hooks (transform, resolveId, load) wait while plugins are starting or reloading, so a page served in that window is transformed by every plugin's hooks and its server HTML matches the client (no hydration mismatch from the design plugin's stamps).
