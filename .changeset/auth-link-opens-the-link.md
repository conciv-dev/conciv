---
'@conciv/cli': minor
---

`conciv auth link <url> --open` opens the login link as well as printing it, so a caller no longer pipes the JSON through `jq` and `open` to log a browser in. The link still prints in the usual envelope, unchanged, because a script that logs its runs needs to keep it. It goes to the platform opener (`open`, `xdg-open`, `start`), or to the command `BROWSER` names when it is set. When no browser can be launched the command still succeeds and prints the link: the code is single use, so the exit status follows the link that was minted, and the reason the browser did not open goes to stderr.
