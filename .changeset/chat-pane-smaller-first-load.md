---
'@conciv/app': patch
---

The chat opens with a smaller first load: the plugin pills no longer pull the settings form stack (TanStack Form) into the chat pane, so the chat route needs 56 modules instead of 74 (157 KB instead of 216 KB).
