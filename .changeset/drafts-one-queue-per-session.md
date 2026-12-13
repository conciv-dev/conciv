---
'@conciv/app': patch
---

Each session's draft is saved through one ordered queue, so no save lands out of order or after the widget is gone. The draft is kept in this browser as the copy that counts: the last edit survives a pane closing, an unmount and a reload, and a queued message sent back after a failed run, or text a plugin adds, lands in the draft whether or not the session's pane is open. The engine keeps a backup of the draft, which a browser with no copy of its own opens; the backup never replaces a draft this browser kept. A session whose engine does not answer still shows its composer after the engine's call deadline.
