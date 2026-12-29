---
'@conciv/app': patch
---

A turn's estimated height now matches the shape the turn actually draws: the answer action bar and its gap are counted only for a turn that has a text answer, so a turn that is only a collapsed trace no longer claims 29px it never uses, and the gap the markdown renderer puts around a code fence is counted between the fence and the prose around it.
