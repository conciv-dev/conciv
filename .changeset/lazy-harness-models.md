---
'@conciv/backend-defaults': patch
---

The engine no longer lists every harness's models when it starts. A harness's model list is probed only when something asks for that harness's models (the model picker, a model switch, a plugin choosing a model), and the saved list and its background refresh work as before. An engine with OpenCode installed no longer spawns `opencode models --verbose` at start for a harness nobody uses.
