# The try session behind Cloudflare Turnstile, through a site plugin

Status: approved by the maintainer, 2026-11-30 ("go"). Replaces the earlier Ipc draft of this file.

## Why

- The try-it session token and its httpOnly cookie are minted by `getTrySession`
  (`apps/site/src/lib/try-session.functions.ts:14`), a GET server function that `mountLiveWidget` calls on every page
  load (`mount-live-widget.ts:73`). Anyone can call it. Minting must sit behind Cloudflare Turnstile.
- `/pair/<anything>` printed URL text into a command agents are told to run. `/pair` becomes one static page (see below).

## The design: the site writes a plugin that try-it uses

Only existing plugin mechanics: `Contract.define`, `ctx.provide`, `ctx.use` (`frontend-plugin-api/src/core.ts:41-57`,
`context.ts:38-60`; runtime `frontend-app-api/src/plugin/host.tsx:219-252, 676-695`) and code-composed plugins
(`mount-live-widget.ts:80-88` already composes try-it with its own `windowEntry`). No new API, no function in options,
no URL in options.

1. **try-it declares what it needs**, a contract exported from `@conciv/plugin-try-it` (type and id only):
   ```ts
   export type TrySession = {start: () => Promise<{token: string}>}
   export const TrySession = Contract.define<TrySession, 'try-session'>('try-session')
   ```
2. **The site provides it** with a plugin in its own code, id `try-session`, composed next to try-it. `setup` calls
   `ctx.provide(TrySession, {start})` synchronously (a provide after setup is ignored, `host.tsx:679`). `start()`:
   - runs Cloudflare Turnstile (script `https://challenges.cloudflare.com/turnstile/v0/api.js`, managed mode, sitekey
     `0x4AAAAAAGaBm5D18Lk9Owlf`, `data-action="turnstile-spin-v1"`) and gets its single-use token;
   - calls the site's new POST server function `startTrySession` with it (zod input);
   - returns `{token}`, or throws a catalog error.
3. **`startTrySession`** (server): `siteverify` with the Worker secret `TURNSTILE_SECRET_KEY` (server only), requires
   `success === true`, `action === 'turnstile-spin-v1'`, hostname in the allowlist (conciv.dev, the preview host,
   localhost). Only then mints the uuid, sets the cookie and returns the token. `getTrySession` only reads a valid
   existing cookie and never mints.
4. **try-it uses it**: `ctx.use(TrySession)`. With a valid cookie from earlier it starts as today. Otherwise its pane
   shows a start step; `start()` returns the token and the connect flow begins. `inactive` (no provider, every other
   host): the pane says a session cannot start here. `pending`: waits.
5. **The token reaches try-it through the contract, not options.** try-it's `token` option becomes optional: given (a
   valid cookie at mount) it is used; absent, the contract supplies it.

## Failures (never a cookie or token, never a silent pass)

- Turnstile errors, expires or times out in the browser: the pane shows the catalog message, retry resets the widget.
- `siteverify` `success: false` (`invalid-input-response`, `timeout-or-duplicate`, ...), or action/hostname mismatch:
  refused with a catalog error; logged.
- `siteverify` unreachable or 5xx, or the secret missing: "verification unavailable", logged where Sentry sees it.
- Every message comes from `@conciv/errors`.

## /pair

- `/pair` (no parameter) reads the token from the cookie on the server with the same uuid check as `getTrySession`
  (shared, not copied) and shows the real command; with no valid cookie it shows a placeholder and says to open the
  Try it pane. `routes/pair.$token.ts` is deleted. The try-it pane links `${origin}/pair`
  (`connect-pane.tsx:106`).

## Keys

- Dev: Cloudflare's test keys (sitekey `1x00000000000000000000AA` always passes, `2x00000000000000000000AB` always
  fails; secret `1x0000000000000000000000000000000AA`) through `.dev.vars`, never real values in the repo.
- Production and preview: the maintainer sets `TURNSTILE_SECRET_KEY` with `wrangler secret put` (and `--env preview`).

## Proof

- One journey test, cheapest level: the site plugin provides, try-it reads `active` and gets the token; without it,
  try-it reads `inactive` and shows the message.
- Dev server, Chromium and Firefox: pass key starts a session and sets the cookie; fail key sets no cookie and `/pair`
  shows the placeholder; `/pair/anything` is 404.
- After deploy: a real token passes, the same token sent again is refused.
