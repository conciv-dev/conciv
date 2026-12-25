# @internal/open-browser

## Overview

One function, `openBrowser(url, env)`: it hands a URL to a browser and resolves when a browser was launched, or
rejects with the reason none was. `@conciv/cli` uses it for `conciv auth link <url> --open`, where the exit code
has to follow whether a browser actually started.

What it does, in order:

- `BROWSER=none` opens nothing and succeeds. The caller asked for no browser, so that is not a failure.
- A `BROWSER` ending in `.js`, `.mjs` or `.cjs` is a script: it runs with `process.execPath` and the URL as its only
  argument. This is the path an agent uses to hand the URL to the browser it already drives.
- Any other `BROWSER` names an app, passed to `open` with `BROWSER_ARGS` split on spaces as its arguments.
- With no `BROWSER`, the platform's own opener (`open`, `xdg-open`, PowerShell's `Start`), through the `open`
  package.

It never waits for the browser: the promise settles once the launcher has started, not when a page is showing.

## Attribution

This is a port of Vite's `openBrowser`, read from `vite@8.3.5`
(`dist/node/chunks/node.js`, built from `src/node/server/openBrowser.ts`). Vite is MIT licensed, copyright (c)
2019-present VoidZero Inc. and Vite contributors. Vite's own file is in turn modified from create-react-app
(MIT, copyright (c) 2015-present, Facebook, Inc.).

Kept from Vite: reading `BROWSER` itself, because the `open` package does not; `BROWSER_ARGS` split on spaces;
`none` meaning do not open; a `BROWSER` script run with node; and dropping `BROWSER=open` on macOS so it does not
ask `open` to open `open`.

Changed, and why:

- **It reports failure instead of logging it.** Vite's version takes a logger, writes the error there and returns
  `true`, which suits a dev server that has already started. `--open` has to exit non-zero when no browser opened,
  so this one rejects and the caller decides.
- **The script path takes only the URL**, where Vite also forwards `process.argv.slice(2)`. Those are the host
  CLI's own arguments; a `conciv` subcommand and its flags are not something a browser script should receive.
- **The script's output is not inherited.** `conciv` prints one JSON document on stdout, so a browser script may
  not write into it. The script is given the same `env` the caller passed in, rather than inheriting this
  process's.

- **On macOS the launcher's exit code is checked.** `open -a <name>` fails with
  `_LSOpenURLsWithCompletionHandler() failed … error -10811` and exit 1 for a name that is not a registered
  application, and emits no `error` event, so Vite's `subprocess.on('error', reject)` does not see it and the launch
  looks like a success. macOS `open` returns as soon as it has handed the URL over, so waiting for it costs nothing
  (the child is `ref`'d first, or the event loop would drain before it closes). On other platforms the child may be
  the browser itself, so it is not waited on.
- **The already-running-browser reuse is left out.** Vite greps `ps cax` for a running Chromium browser and drives
  it with `osascript openChrome.js`, so the URL opens in a tab of the browser you already have open. That needs
  Vite's `bin/openChrome.js` on disk, resolved relative to the package. `@conciv/cli` bundles this package into one
  file, so a sibling asset is not there at runtime, and inlining the AppleScript is a second port of something this
  package cannot test. Without it, macOS opens the URL through `open`, which the running browser handles anyway;
  what is lost is only Vite's preference for an already-open Chromium over the default browser.
