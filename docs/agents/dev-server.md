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

Run it from the host's own directory. It walks up from the cwd for the `.conciv/server.json` the dev server
wrote there, so from the repo root it answers `no conciv engine state found here or in any parent directory`.

The link carries a credential, and `--open` does not hide it: the opener hands the URL to a child process as an
argument, so it is in `ps` for any process on this machine, exactly as `open "$(… auth link …)"` would be. The
URL fragment only keeps the code out of the server's log and out of the `Referer` of every request the page makes
afterwards. That is an accepted trade here because the one-time code is short-lived and single use: a watcher that
redeems it first spends it, and the legitimate browser then fails loudly instead of sharing the trust. A granted
token is neither — it is reusable for its whole lifetime — so the trade does not carry over, which is why
`conciv auth grant` has `--out` and why anything you script yourself should keep a credential out of its argv.

## The whole thing

```bash
# 1. the host's dev server, through turbo, which builds the widget bundle and every other package
#    the host depends on first — its vite config imports @conciv/it, so `pnpm dev` inside the host
#    directory fails on a fresh checkout with `Cannot find module …/@conciv/it/dist/plugin/vite.js`
TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=<host-package>
#    <host-package> is the name in the host's package.json (design-playground-example), not the
#    directory; note the port it prints

# 2. log the widget in, from the host's own directory: mint a one-time link and open it
cd apps/examples/<host>
pnpm exec conciv auth link http://localhost:<port>/ --open
# the link is the page URL with #conciv_otp=<code>; opening it IS the login
# it prints the link too, and exits non-zero if no browser could be started

# 3. confirm
#    list_tabs now shows the page with a tab id and state "visible"
```

`--open` logs in whichever browser the OS opens, which is what a person wants. An agent driving its
own page opens the link in _that_ browser instead: drop `--open` and read `.data.link` from the JSON
(or point `BROWSER` at a `.mjs` script, which is run with the link), and hand it to a browser with a
persistent profile, so the trust survives and step 2 is not needed next time:

```js
import pkg from '<repo>/node_modules/.pnpm/playwright@<version>/node_modules/playwright/index.js'
const {chromium} = pkg
const browser = await chromium.launchPersistentContext('/tmp/<something>/profile', {headless: true})
try {
  const page = await browser.newPage()
  await page.goto(process.env.CONCIV_LINK, {waitUntil: 'domcontentloaded', timeout: 60000})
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

## A scripted browser or a CI run: a reusable token, no code

The login above is one command, but the code it mints is single-use, so every fresh browser context
pays the round trip again. A scripted browser or a CI job can hold a reusable credential instead. A
process that can read the project's `.conciv/server.json` is, by the operating system's own answer,
the user on this machine, so it may ask the engine to grant a browser token. The grant is a trust row
like any other: it has an id, a label, a grant time, and it dies on `conciv auth revoke`. The row keeps the
origin of the URL you pass and nothing else of it, so a path, query, fragment or userinfo never reaches the trust
file nor the output of `conciv auth revoke`.

```sh
conciv auth grant http://localhost:3000/ --label 'a Playwright context' --ttl 2h --out .conciv/ci-token
{"ok": true, "data": {"id": "ee1071e1", "expiresAt": 1764500000000, "storageKey": "conciv:engine-token:http://127.0.0.1:52192", "path": "/…/.conciv/ci-token"}}
```

`--out` writes the token to that path, readable by its owner alone, and the answer then carries everything
but the token, so nothing a CI job logs holds the credential and no caller is tempted to interpolate it into
another command's arguments. Without `--out` the token is in the answer, which is fine for
`TOKEN=$(conciv auth grant …)` and wrong for anything that prints or forwards it.

A grant dies on its own: `--ttl` is how long it lives, written the way a person types a duration (`90s`,
`30m`, `2h`, `7d`), one hour by default and thirty days at most, and `expiresAt` is when the engine will stop
trusting it. Revoking is still immediate; the lifetime is what covers the token a job leaked into a log and
nobody noticed. A browser the engine trusts because a person typed a login code has no lifetime, and
`conciv auth revoke` prints `"expiresAt": null` for it.

`storageKey` is the `localStorage` key the widget reads its token from, spelled by the engine's own
speller (`engineTokenStorageKey` in `@conciv/client`), so a caller never guesses it. `id` is the row
`conciv auth revoke` lists. Seed the token before the page loads:

```ts
await context.addInitScript(([key, token]) => localStorage.setItem(key, token), [storageKey, token])
```

A CI job running many pages can do it once with a saved `storageState` holding the same key instead
of an init script per context, and reads the token from the `--out` file rather than from its own logs. The widget then signs in through the stored-token path and no code is
printed. Wait for a UI signal (the composer, the launcher), never Playwright's `networkidle`: the
widget keeps a live socket, so the page is never idle. Revoke when done with `conciv auth revoke
<id>`, or `--all`; the engine notices within 250ms and closes every socket holding that token.

Use this when the browser is disposable — a fresh context per run, CI. Use the persistent profile
above when the same browser comes back, which is cheaper still because it skips even the grant.

## The token never rides the URL

Put the token in `localStorage`, never in a query parameter. A token in `?conciv_auth_token=` lands
in the engine's access log and in the `Referer` header of every request the page makes afterwards,
which is the leak the magic link's URL fragment exists to prevent. Only the one-time login code is
ever allowed in a URL, and only in its fragment.

## Which origin the page may be served from

Both doors into the engine — the rpc WebSocket and plain HTTP — are gated by the same check, so there is one answer
rather than two. The engine's app runs `corsMiddleware` on every request before any route, the socket route included
(`packages/backend-defaults/src/engine/app.ts:447` before `:458`), and that middleware refuses:

- a `Host` header that is not a loopback authority, with `403 forbidden host`
  (`packages/backend-defaults/src/engine/lib/cors.ts:60`), so the page must address the engine as
  `http://localhost:<port>`, `http://127.0.0.1:<port>` or `http://[::1]:<port>`;
- an `Origin` that is neither a loopback origin nor one the engine was started with, with `403 forbidden origin`
  (`cors.ts:61`, `originAllowed` at `cors.ts:23`). Under the Vite plugin the extra origins are the dev server's own
  resolved URLs, local and network (`packages/unplugin/src/core/vite.ts:242`).

So: **serve the scripted page from a loopback origin, on any port**. A page served from a LAN address is refused on
both paths unless that exact origin is one the dev server printed. A non-browser client that sends no `Origin` at all
is allowed on both paths.

What differs between the two doors is only _when_ an untrusted caller is turned away, not from where: the engine gate
answers 401 to an untrusted non-upgrade request, while it lets an untrusted upgrade through
(`packages/backend-defaults/src/engine/engine-login.ts:431`) so the browser can present its token to `auth.trust`
after the socket opens.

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
- `conciv auth grant <url> [--label …] [--ttl …] [--out …]` — `packages/cli/src/auth.ts`, `runGrant`. Calls
  `auth.grantBrowser` with the engine token and returns `{token, id, expiresAt, storageKey}`, or, with
  `--out`, the same without the token and with the `path` it wrote. The procedure is
  gated by `context.engineCaller`, mints through the same `browsers.grant` the Vite DevTools dock
  uses, and a granted token can neither issue a login code nor grant another. The lifetime lands on the
  trust row as `expiresAt`, and the engine refuses the token from then on and closes the socket holding it
  (`packages/backend-defaults/src/engine/engine-login.ts`, `rowLives` and `hold`).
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

## When it does not work

- `FORBIDDEN` from `conciv auth grant`: the command did not reach the engine with the agent token. Run it inside the
  project that started the dev server; it walks up from the cwd for `.conciv/server.json`.
- The widget still asks for a code: the key is wrong. Compare the `storageKey` the grant printed with the api base the
  page gives the widget — the port, and `localhost` against `127.0.0.1`, must match.
- The socket closes with code 1008 mid-run: the grant was revoked, or its `--ttl` ran out. `conciv auth
  revoke` with no id lists what is still trusted and when each row expires.
