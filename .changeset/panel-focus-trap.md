---
'@conciv/app': patch
---

Opening the chat panel focuses the composer through the panel's focus trap, once per open: a composer that mounts late no longer takes focus from a control the user already moved to inside the panel.
