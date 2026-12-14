---
'@conciv/app': patch
---

The widget's components read the engine client, query client, API base, grab provider, layer stack and root node from the hooks that own them instead of copies in the app context. No behavior changes.
