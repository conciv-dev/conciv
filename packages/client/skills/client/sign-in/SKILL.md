---
name: sign-in
description: Use when a browser must sign in to the conciv engine, when mounting the widget from a new host or framework starter, when touching the login dialog, the magic link (#conciv_otp=), login codes, stored engine tokens, EngineTrust (requestTrust, requestTrustWithCode, requestAuthCode), or when a sign-in fails, loops, hangs, or leaves a code in the URL.
---

# Signing a browser in to the conciv engine

## Overview

The engine runs on the developer's machine and can read the project, run commands and open the editor, so every browser
must prove it belongs to the developer before any call but `auth.*` is accepted. Proof is a 6-digit one-time code
the engine prints in the terminal; the browser trades it for a bearer token and keeps that token. A magic link carries
the same code in the URL fragment so one click signs in.

## The flow

1. **Stored token.** `trust.requestTrust({storedOnly: true})` asks the engine with the token kept in `localStorage`
   (key prefix `conciv:engine-token:`, `packages/client/src/connection/engine-connection.ts:107`).
2. **Magic-link code.** If that fails and the page was opened from a link, the code from `#conciv_otp=` is exchanged.
3. **Code entry.** Otherwise the login dialog asks the engine to print a code (`requestAuthCode`) and the user types
   it (`requestTrustWithCode`).

This order is `resolveEngineLogin` (`packages/frontend-defaults/src/app/engine-login.tsx:115`). Keep it: a stored
token must win over a link, and a spent link must fall through to code entry, never to an error page.

## The API

`EngineTrust` (`packages/client/src/connection/engine-connection.ts:80`), on `connection.trust`:

| Call                               | Answers                                                                                                              |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `requestTrust({storedOnly?})`      | `true` when trusted; `false` (never throws) when refused or the engine is unreachable                                |
| `requestTrustWithCode(code)`       | `{token}` (now trusted, token stored) or `{refused: 'mismatch' \| 'expired'}`; throws when the engine is unreachable |
| `requestAuthCode({reissue?})`      | resolves once the engine printed a code; `reissue: true` replaces the live one                                       |
| `status()` / `subscribe(listener)` | `'checking' \| 'trusted' \| 'untrusted' \| 'revoked' \| 'unreachable'`                                               |

Calls go through `answered(...)` (`packages/client/src/connection/engine-connection.ts:623`), which fails after `authTimeoutMs`, 3 s by default
(`packages/client/src/connection/engine-connection-machine.ts:28`).

## Rules

1. **Consume the magic link before the host router reads the URL.** Call `consumeMagicLinkCode()` from
   `@conciv/client/magic-link` at the very start of the host entry, then hand the code to the widget as
   `mountConciv({loginCode})`. Right after, call `watchMagicLinkCodes(signIn)` from the same module: a page that is
   already open signs in when it is navigated to its link, which changes only the fragment, so the code arrives by
   `popstate`/`hashchange`; listening before the host router does strips it before the router sees it. Hand each
   such code to the mounted widget with `rpc('engine').signIn({code})` (`mountConciv` resolves the widget's `rpc`).
   The unplugin starter does both (`packages/unplugin/src/core/widget-start.ts`); copy it for any new host. Reading
   the code later lets the host router (Next.js app router above all) copy `#conciv_otp=` into its own state and
   write it back after the widget removed it.
2. **Never write the URL yourself.** `consumeMagicLinkCode` reads `#conciv_otp=`, removes only that key, and keeps the
   other fragment keys and the host router's history state (it drops only Next's `__NA` mark so Next resyncs,
   `packages/client/src/magic-link.ts:3`). Build a link with `magicLinkUrl(pageUrl, code)` from
   `@conciv/protocol/magic-link`; never splice the fragment by hand. For a hash route the code goes in the route's
   query (`#/orders?conciv_otp=…`), and taking it out leaves the page on its route.
3. **Only the one-time code rides a URL.** Never put the bearer token in a URL, a log, or build output.
4. **Login calls are mutations with `networkMode: 'always'`.** The connection feeds engine reachability into
   TanStack's `onlineManager`, so a mutation with the default `networkMode: 'online'` pauses forever while the engine
   is down and the user sees nothing. See `packages/frontend-defaults/src/app/engine-login.tsx:134` and `:140`; the `solid-query` skill covers the rest.
5. **Derive the dialog's message from the mutations' state.** No store, no signal, no route param holds "the notice":
   the latest mutation's error or refusal is the message (`current` in `packages/frontend-defaults/src/app/engine-login.tsx`). Typing a digit resets both
   mutations so the message clears.
6. **The engine owns the code's life.** A code lives 5 minutes and is single use (`CODE_LIFETIME_MS`,
   `MAX_CODE_FAILURES`, `packages/backend-defaults/src/engine/engine-login.ts:42`); the 5th wrong try discards it and
   the engine prints a replacement at once, answering `expired`
   (`packages/backend-defaults/src/engine/engine-login.ts:354`). The browser never counts tries or invents a code
   rule of its own; `LOGIN_CODE_PATTERN` (`packages/protocol/src/contract.ts:228`) is the only shape check.
7. **Every failure is shown and logged.** A failed exchange shows `LOGIN_FAILED`, a failed code request
   `LOGIN_CODE_NOT_SENT`, each with a `log.error` (action `login`). Before sign-in the widget logs to the browser
   console at the page level (`CONCIV_LOG_LEVEL`, `error` by default).

## Testing sign-in

- Widget flows: the fake engine from `@internal/test-utils` (`loggedIn: false`, `engine.loginCode()` returns the code
  it printed, `engine.drop()` / `engine.recover()` for an unreachable engine). Drive the dialog by its roles and the
  text a user reads, as the "logging in" flow in `packages/frontend-defaults/test/e2e/shell.e2e.test.tsx` does.
- Engine rules: `packages/backend-defaults/test/it/engine-login.it.test.ts`, through the real auth rpc.
- Host starters and the URL: the root `e2e/` apps (`e2e/nextjs` holds a hydration chunk to prove the link is consumed
  before Next hydrates).

## Common mistakes

| Mistake                                                                      | Result                                                          |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Reading `#conciv_otp=` inside the widget only, after the host router started | The code comes back into the URL on Next.js                     |
| `history.replaceState(null, …)` to strip the code                            | The host router loses its state                                 |
| `useMutation` without `networkMode: 'always'` for a login call               | The dialog freezes silently while the engine is down            |
| A notice kept in a signal or store                                           | It goes stale against the mutation that produced it             |
| Retrying an `expired` code from the browser                                  | The engine already printed a new one; show `LOGIN_CODE_EXPIRED` |
