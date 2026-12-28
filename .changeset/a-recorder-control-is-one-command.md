---
'@conciv/plugin-recorder': patch
---

A recorder control is now one command rather than one message with three optional flags. The engine sends
`{type: 'live', live}`, `{type: 'flush'}` and `{type: 'snapshot'}` as separate commands, so a capture that starts
sends the three it always meant instead of setting three booleans at once, and the page routes them in one place:
the page capture subscribes to the control event once and gives each command to the part that handles it, the boot
state machine for `live` and the flush queue for `flush`. A snapshot asked for while no capture is open used to be
dropped without a word, because the only subscriber for it was the capture session's and a capture that is starting
has none yet; it is now logged as the snapshot that was not taken.
