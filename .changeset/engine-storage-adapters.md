---
'@conciv/backend-app-api': minor
---

The bus reads and writes its events through a new `EventJournal` service: `EventJournalDrizzle.layerDrizzle` is the engine's SQLite storage, `EventJournalMemory.layerMemory` keeps events in memory. `KV.layerMemory` and `PermissionSaved.layerMemory` are in-memory layers over the same interfaces. `Bus.latestSequence` and `Bus.reserveSequence` are removed: use `EventJournal.Service`'s `latestSequence`.
