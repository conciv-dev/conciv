---
'@conciv/app': patch
'@conciv/backend-defaults': patch
'@conciv/errors': patch
---

A login code that expires, or that five wrong tries used up, is replaced at once: the login dialog asks the engine for a new code and says "That code expired. A new code was printed in your terminal.", so there is no "Send a new code" to click first. The engine answers the fifth wrong code with `expired` instead of `mismatch`, because that try drops the code.
