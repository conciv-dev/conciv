---
'@conciv/app': patch
---

The chat opens with a smaller first load: the plugin pills no longer pull the settings form stack (TanStack Form) into the chat pane, so the chat route needs 56 modules instead of 74 (157 KB instead of 216 KB).

The small caps badge on composer pill rows and in the plugins list now centers its label optically, and keeps the same size whatever line height surrounds it.
