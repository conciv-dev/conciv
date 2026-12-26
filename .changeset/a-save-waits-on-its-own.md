---
'@conciv/app': patch
---

A draft save now waits on its own abort notification rather than on one shared promise that settles only when the widget unmounts. Every completed save used to leave a reaction pair on that pending promise, so a mounted widget grew by one pair per autosave — about one per keystroke — for as long as it stayed mounted. Each save registers one `abort` listener and removes it when it settles; a save still in flight when the widget goes away still resolves to a save that did not land, instead of hanging.
