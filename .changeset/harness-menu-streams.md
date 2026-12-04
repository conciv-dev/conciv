---
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
'@conciv/app': patch
---

The model menu shows each harness as soon as the engine has it. `meta.harnesses` is now an event iterator that yields
the harnesses settled so far each time one settles, so a CLI that is slow to list its models (a first `opencode models`
on a fresh home) no longer holds back the other harnesses or their "not logged in" notice.
