---
'@conciv/plugin-whiteboard': patch
---

The whiteboard runs on TanStack DB 1.0 (RC). Its collections write confirmed and remote rows as upserts, which the 1.0
duplicate-key check requires, and it waits for a write with `transaction.when('settled')`.
