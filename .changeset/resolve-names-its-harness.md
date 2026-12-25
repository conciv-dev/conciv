---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/errors': patch
---

`sessions.resolve` no longer answers a harness session id with the engine's boot harness. A harness session id is unique only inside its harness, so the call is resolved against a kind: the optional `harnessKind` on the input, else the kind the caller's own `x-conciv-client` names. With a kind it answers the session that holds that thread under it, or claims one. With no kind it answers the one session that holds the thread under any kind, whatever that kind is, and when two kinds hold it the call fails with `HARNESS_SESSION_AMBIGUOUS` naming both kinds instead of guessing one.
