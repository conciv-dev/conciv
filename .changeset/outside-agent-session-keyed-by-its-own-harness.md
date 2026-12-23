---
'@conciv/backend-defaults': patch
---

An outside agent's conciv session is keyed by the agent's own harness instead of the engine's. The engine stamped every agent row with the harness it runs itself, so a Codex thread id was stored as if it were a Claude session and two agents whose thread ids happen to match shared one conciv session. The caller's kind already travels in the `x-conciv-client` header the hub sends; the engine now reads it where it admits a hub call, validates it against the known harness ids, and falls back to its own harness when the caller named none.
