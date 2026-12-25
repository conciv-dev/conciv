---
'@conciv/cli': minor
---

`conciv auth link <url> --open` opens the login link as well as printing it, so a caller no longer pipes the JSON through `jq` and `open` to log a browser in. The link still prints in the usual envelope, unchanged, because a script that logs its runs needs to keep it. Opening is the `open` package, the same one Vite uses; `BROWSER`, which `open` does not read, still names a command to run with the link as its only argument. `--open` means the caller asked for a browser, so a browser that cannot be started makes the command exit non-zero with the reason on stderr: the link stays on stdout and unused, and a script that chains on `--open` stops instead of running on with nobody logged in.
