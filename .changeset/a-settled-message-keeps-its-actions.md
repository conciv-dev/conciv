---
'@conciv/ui-kit-chat': patch
---

A message's action row now hides only while that message's own turn runs, so a reader can hover an earlier reply and copy it while the next one streams; before, one running turn hid the actions of every message in the thread. Sending also glides to the end instead of cutting to it: `sendFromUser` takes the same smooth path the Latest button uses, and only a thread already at its end lands instantly.
