---
'@conciv/plugin-try-it': patch
'@conciv/errors': patch
---

try-it starts a session through the host's `TrySession` contract when it has no token: its pane offers a start step, shows the host's failure message with a retry, and says when the host cannot start one. New `siteErrors` entries for a refused, expired or unavailable try session check.
