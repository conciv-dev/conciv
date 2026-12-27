---
'@conciv/backend-defaults': patch
'@conciv/app': patch
'@conciv/backend': patch
---

Page commands queue one at a time per browser tab, so two sessions acting on the same page never interleave. A chat turn's backgrounded Code Mode job keeps the tab the turn was sent from. The acting notice reports a failed Open or Stop instead of dropping it.
