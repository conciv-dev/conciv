---
'@conciv/app': patch
---

The page snapshot names a control as a screen reader does, leaving out text hidden with aria-hidden (a button "Deny" with an esc hint is "Deny", not "Denyesc"), and with the agent's inspection of conciv off, page reads leave out every part of conciv's UI, also what is not in its shadow root.
