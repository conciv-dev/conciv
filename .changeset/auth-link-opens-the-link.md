---
'@conciv/cli': minor
---

`conciv auth link <url> --open` opens the login link as well as printing it, so a caller no longer pipes the JSON through `jq` and `open` to log a browser in. The link still prints in the usual envelope, unchanged, because a script that logs its runs needs to keep it. Opening is `@internal/open-browser`, a port of Vite's own `openBrowser`: `BROWSER` names the browser to use (with `BROWSER_ARGS`), a `BROWSER` ending in `.mjs`, `.js` or `.cjs` is run with node and the link, `none` opens nothing, and otherwise the platform's opener gets it. `--open` means the caller asked for a browser, so a browser that cannot be started makes the command exit non-zero with the reason on stderr: the link stays on stdout and unused, and a script that chains on `--open` stops instead of running on with nobody logged in.
