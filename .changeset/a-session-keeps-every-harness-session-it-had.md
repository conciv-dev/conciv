---
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
---

A conciv session keeps every harness session it has been on. The harness kind and thread id lived on the session row under one unique index, so switching a chat's harness overwrote the only reverse lookup there was: after a switch, yesterday's Codex or Claude thread could no longer find the chat it belongs to, and a search through it answered nothing. Those threads are now rows of their own in `session_harnesses`, insert-only, one open row per chat and the rest stamped with the instant they ended, so resolving, opening, previewing or searching a past thread answers the session that owned it. The migration carries over every thread a database already held, the current one and every one an earlier switch left behind, and deletes the `conciv.session.earlierNatives` blob that stood in for them. A chat that switches back onto a thread it held reopens that row instead of failing the turn.
