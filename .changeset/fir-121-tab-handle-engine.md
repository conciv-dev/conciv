---
'@conciv/protocol': patch
'@conciv/types': patch
'@conciv/errors': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/cli': patch
---

An agent names a page by its browser tab id: the hub and `--tab` take it, `list_tabs` lists one row per browser tab with its session, `closed: true` adds recently closed tabs, and a call into a closed tab says so.
