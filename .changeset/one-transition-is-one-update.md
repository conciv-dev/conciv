---
'@conciv/plugin-recorder': patch
---

The recorder's Solid machine driver writes its state and runs the transition's effects in one update, so a reader cannot observe the new state before the effects that belong to it have run, and two effects that each dispatch no longer produce separate updates. Every recorder driver goes through that one helper, so this covers the flusher, the visibility pause, the panel and the capture session. The panel reads one memo over the machine's status rather than reaching into the state at six call sites.
