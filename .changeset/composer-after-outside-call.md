---
'@conciv/client': patch
---

The composer is ready again once an outside call ends: a mirrored agent or CLI call leaves the chat stream open with no run to close it, so the session stopped treating itself as answering only while such a call was still running. It now does so for the call that just ended too, which is what left the composer offering Stop — and, after a Stop, refusing Enter for good.
