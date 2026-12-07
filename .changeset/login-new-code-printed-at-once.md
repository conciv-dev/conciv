---
'@conciv/app': patch
'@conciv/backend-defaults': patch
'@conciv/errors': patch
---

A login code that expires, or that five wrong tries used up, is replaced at once by the engine, as devframe does: on an `expired` answer the engine prints a new code itself, and the login dialog says "That code expired. A new code was printed in your terminal.", so there is no "Send a new code" to click first. The engine answers the fifth wrong code with `expired` instead of `mismatch`, because that try drops the code. The login dialog's engine calls are mutations whose state is the notice it shows; a refused code is logged without the code.
