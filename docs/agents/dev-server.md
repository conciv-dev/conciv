# Running a host with its widget logged in

How to get from nothing to a page an agent can act in. The dev loop itself (what rebuilds what) is
in `toolchain.md`; this file is only the runbook, including the widget login, which is the step
people keep stopping at.

A page runs the conciv widget, but the widget is not trusted by the engine until that browser logs
in. Until it does, `list_tabs` shows the page with `state: "unauthorized"` and no tab id, and
nothing can act in it. **This does not need a human.** The engine issues one-time login codes over
its own rpc, and the CLI wraps that.

The login itself is one command — mint a link and open it. The rest below is just running the host.

```bash
pnpm exec conciv auth link http://localhost:<port>/ --open
```

## The whole thing

```bash
# 1. the widget bundle, once, and after any ui-kit or app change
TURBO_CONCURRENCY=70% pnpm exec turbo run build --filter=@conciv/app

# 2. the host's dev server, from the host's own directory
cd apps/examples/<host>
pnpm dev                       # note the port it prints

# 3. log the widget in: mint a one-time link and open it
pnpm exec conciv auth link http://localhost:<port>/ --open
# the link is the page URL with #conciv_otp=<code>; opening it IS the login
# it prints the link too, and exits non-zero if no browser could be started

# 4. confirm
#    list_tabs now shows the page with a tab id and state "visible"
```

`--open` logs in whichever browser the OS opens, which is what a person wants. An agent driving its
own page opens the link in _that_ browser instead: drop `--open` and read `.data.link` from the JSON
(or point `BROWSER` at a `.mjs` script, which is run with the link), and hand it to a browser with a
persistent profile, so the trust survives and step 3 is not needed next time:

```js
import pkg from '<repo>/node_modules/.pnpm/playwright@<version>/node_modules/playwright/index.js'
const {chromium} = pkg
const browser = await chromium.launchPersistentContext('/tmp/<something>/profile', {headless: true})
try {
  const page = await browser.newPage()
  await page.goto(process.argv[2], {waitUntil: 'domcontentloaded', timeout: 60000})
  await page.waitForTimeout(6000)
} finally {
  await browser.close()
}
```

Three things that file is easy to get wrong, each of which cost a run:

- `playwright` is not resolvable by bare name from a script outside the workspace, and the path
  carries the version. Get it from the repo rather than writing one down:
  `node -e "console.log(require.resolve('playwright'))"`.
- It is CommonJS, so `import {chromium} from ...` fails with `Named export 'chromium' not found`.
  Import the default and destructure, as above.
- **Close the browser in a `finally`.** `launchPersistentContext` without it leaves a headless
  Chromium running for the life of the machine; three of them were still holding authorized widget
  sessions hours after the sessions that opened them had ended. The trust is in the profile
  directory, not in the running browser, so closing it costs nothing — the next run reuses it and
  skips the login entirely.

## What the pieces are

- `conciv auth link <url>` — `packages/cli/src/auth.ts`, `runLink`. Finds the local engine, calls
  `auth.issueCode()` over rpc with the engine token, and returns `{link, expiresAt}`. `--open` also
  hands the link to a browser, through `@internal/open-browser`: the browser `BROWSER` names, a
  `BROWSER` script (`.mjs`, `.js`, `.cjs`) run with node and the link, or else the platform's own
  opener. It prints the link either way, and when no browser could be started it says why on stderr
  and exits non-zero, so `--open && <next step>` stops instead of running on with nobody logged in.
- The link is the page URL with `#conciv_otp=<code>` appended — `magicLinkUrl` in
  `packages/protocol/src/magic-link.ts`. The widget reads the fragment on load and exchanges it.
- The code is six digits, single-use, and expires. `makeCodeStore` in
  `packages/backend-defaults/src/engine/engine-login.ts` holds one at a time and counts failures.
- `conciv auth revoke` lists trusted browsers, `--all` forgets them. Use it to prove the login path
  from scratch rather than assuming a stale trust is doing the work.

The dev server also prints a `Code:` and a `Link:` line for a human. An agent uses `conciv auth
link` instead: do not go hunting a code out of server logs, which reads as credential-hunting and
will be refused.

## Why this is worth knowing

Without it, anything that needs a live page — `design_check` against a real route, a capability
call through `execute_typescript`, a screenshot of the running widget — looks blocked, and gets
written up as "blocked on widget authorization" when it is one command against a server that is
already running.

## Stopping a server

Kill only the listener, by the pid you started:

```bash
kill $(lsof -ti tcp:<port> -sTCP:LISTEN)
```

Never `kill $(lsof -ti tcp:<port>)` without `-sTCP:LISTEN`: that also matches the user's connected
browser and kills their tab. Never `pkill -f vite`, `killall`, or any pattern kill — it takes down
servers other sessions and the user are using. Kill a pid you captured, or nothing.
