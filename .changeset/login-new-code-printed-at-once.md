---
'@conciv/app': patch
'@conciv/backend-defaults': patch
'@conciv/errors': patch
'@conciv/client': patch
'@conciv/unplugin': patch
---

A login code that expires, or that five wrong tries used up, is replaced at once by the engine, as devframe does: on an `expired` answer the engine prints a new code itself, and the login dialog says "That code expired. A new code was printed in your terminal.", so there is no "Send a new code" to click first. The engine answers the fifth wrong code with `expired` instead of `mismatch`, because that try drops the code. The login dialog's engine calls are mutations whose state is the notice it shows; a refused code is logged without the code. While the dev server is down, a code typed in the login dialog says the login failed and "Send a new code" says no code was sent, instead of showing nothing. The widget's logs before sign-in, the login dialog's included, now reach the browser console at the page's log level instead of being dropped until the engine names a level.
