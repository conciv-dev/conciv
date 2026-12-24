# A scripted browser reaches a signed-in widget without a code

Status: proposed.

## The problem

Every door into a signed-in widget ends at a one-time code. For a person that is right: the code is how someone who
can read the terminal proves they are the one sitting at this machine. For a scripted browser or a CI run it is a
hand-crank — mint a code, paste the magic link, repeat for the next browser context, because the code is single-use.

The tracked issue says an agent cannot reach a signed-in page "except minting a single-use code by hand". Measured: the
_hand_ part is already false. `conciv auth link <url>` reads the project's `.conciv/server.json` and mints a code
with no human in the loop (`packages/cli/src/auth.ts:30-38`, proven by `packages/cli/test/it/auth.it.test.ts`). What
is true, and what this spec is about, is that the credential it mints is **single-use and short-lived**, so every
fresh browser context pays the round trip again — and a credential that cannot be reused is the thing a CI job needs
and does not have.

The page-tools issue records the same friction from the agent's side: an agent is told to ask the user for a code that is not
printed until a widget asks for one, and the bench numbers show agents leaving for Playwright rather than paying it.

## What already exists

Five doors reach the engine today, and only the last one is missing.

| Door                               | Where                                                                          | Who holds it                  |
| ---------------------------------- | ------------------------------------------------------------------------------ | ----------------------------- |
| One-time code and magic link       | `client/src/magic-link.ts`, `engine-login.ts` `exchange`                       | a person reading the terminal |
| Stored browser token               | `engine-connection.ts` `ask`, localStorage `conciv:engine-token:<apiBase>`     | a returning browser           |
| Agent token, trusted at connect    | `engine-login.ts` `makeConnectionTrust`                                        | the CLI, the harness, MCP     |
| Token handed in by the host page   | `app/src/native-entry.ts`                                                      | a native host                 |
| Vite DevTools dock, no code at all | `unplugin/src/core/vite.ts`, rpc `conciv:engine-token` → `engine.trustBrowser` | the dev server itself         |

The dock door is the precedent this spec generalises. It already grants a browser token with no code, on one
argument: the caller reached the engine through a channel only a local process can reach. A login code is not a
different kind of proof — it is how a _person_ demonstrates that same fact, by reading something only a local
terminal shows.

## Three of the four open questions are already answered by the code

**Loopback only.** `packages/serve/src/index.ts` hard-codes `hostname: '127.0.0.1'`. There is no off-loopback bind
to refuse. This becomes a test that pins the bind, not a configuration choice.

**Same trust or narrower.** Narrower, and more narrowly than first read. Engine authority is fixed when the socket
opens, from the connect URL alone — `socket-gate.ts:148` reads the token off `socket.connectUrl` and `:196` sets
`engineCaller: trust.isEngine(offered)`. Proven by probe: a socket that presents the **agent** token to `auth.trust`
after opening is fully trusted and is still refused `auth.issueCode` with FORBIDDEN. So engine authority rides the
connect URL, not the trust decision, and a token placed in `localStorage` can never confer it, whichever token it is.
A token from `grantBrowser` is refused engine-caller procedures on every path tested: admitted by `auth.trust`,
presented in the connect URL, and over plain HTTP.

That makes the storage route safe by two independent facts rather than one, and it means the reason to grant a token
rather than reuse `CONCIV_TOKEN` is no longer authority — it is identity and revocation: a grant has its own row,
its own grant time, and dies on `conciv auth revoke`, which the agent token does not.

**Per project or per machine.** Per project, by construction. The trust store lives in the project's state dir, is
found by walking up from the cwd, and `conciv auth revoke [id|--all]` already revokes from it and closes the live
sockets it revoked (`watchTrustedBrowsers`). A machine-wide token would need a second store; it would also outlive
the project it was minted for. We are not building one.

## The decision: no pre-shared token

devframe's `clientAuthTokens` are static strings read from its config, trusted forever, because a devframe server
could be remote or shared and had no better secret to hand. We have a better one already.

The engine writes `~/.conciv/dev-endpoint.json` at mode `0600`, holding the agent token, and the CLI already reads
it to mint a code. Any process that can read that file is, by the operating system's own answer, the user on this
machine. A pre-shared token adds nothing to that and takes away something: an environment variable is visible in
`ps`, is inherited by every child process, and lands in CI logs; a config value gets committed.

So the secret stays where it is, and we add the door the dock already proved:

**A local process that holds engine authority may ask the engine to grant a browser token, naming who the grant is
for.** That is strictly stronger than a pre-shared token: each grant has its own identity, its own grant time, and
its own revocation, and none of them is engine authority.

## The design

1. **`auth.grantBrowser`** joins the auth contract next to `issueCode`, gated the same way — `context.engineCaller`
   or `FORBIDDEN`. It takes the grantee's label and the origin the grant is for, and answers the token that
   `browsers.grant` mints. The trust row it writes is the one `conciv auth revoke` already lists.

2. **`conciv auth grant <url>`** is its CLI, shaped like `runLink`: resolve the local engine, refuse without a
   token, call the procedure, answer JSON. What it prints is the token and the storage key to place it under, so a
   caller never has to know how the key is spelled.

3. **The grantee presents it as a returning browser does** — the stored token, read by `ask` on mount and offered to
   `auth.trust`. A scripted browser seeds it with `addInitScript` or a saved `storageState`; a CI run does the same
   once per job. It does **not** ride the URL. devframe's first rule is that the code must not reach the server, its
   access log, or a `Referer` header, and a token in `?conciv_auth_token=` would do all three. No browser-side
   product change is needed for this step — the stored-token path already exists and already works.

4. **The dock stops being a bespoke door** and calls `grantBrowser` with its label, so there is one grant pipeline
   with one audit trail rather than two call sites that both mint trust.

5. **A refusal says which door it tried.** A run that reaches the engine untrusted reports whether it presented a
   stored token, a code, or nothing, so a CI failure does not read as "the widget did not load".

### Deliberately not in scope

- **Expiring grants.** A granted token is revocable, not expiring, which is what a person's grant already is. An
  `expiresAt` on the trust row is a real feature for a shared CI machine; it is not this one, and adding it later
  touches one schema and one check.
- **A narrower-than-browser grant.** An agent needs the page tools, which is what a browser has. Splitting browser
  authority into scopes is a separate design and would be the first thing in this area we cannot justify from code
  that already exists.

## What the probe proved, and what it did not

Run against origin/main `7e912bdb85` through the real rpc, nothing committed.

- A second client that was never logged in, holding only a granted token, goes from `this connection is not trusted`
  to `auth.trust → {trusted: true}` to a working gated call. Same token works in the connect URL and over plain HTTP.
- That token is refused `auth.issueCode` with `only the engine token may issue a login code` on all three paths; the
  agent token in the connect URL is answered.
- The storage key is `conciv:engine-token:<normalizeApiBase(apiBase)>` — `engine-connection.ts:128,161`, normalised
  by `browser-transport.ts:38` to origin plus path without a trailing slash. The value is the raw token, no wrapper.
- `auth.trust`, `auth.exchange` and `auth.requestCode` are open paths; `issueCode` is deliberately absent from that
  list. An untrusted WebSocket is allowed to upgrade (`engine-login.ts:391-394`); only non-upgrade requests get 401,
  which is why a post-open `auth.trust` exists at all.

Both gaps the rpc-level probe left open are now closed, one by measurement and one by reading the code it named.

**The browser-level seed is measured.** `packages/frontend-defaults/test/e2e/granted-browser.e2e.test.tsx`, run
against a real engine in a real Chromium: a browser holding nothing but a granted token under the key the grant
names opens the widget signed in, with no authorize dialog and no code to type, and the status button reaches "no
longer authorized" the moment the engine revokes the grant. The claim is no longer inferred.

**Origin handling does not differ between the two doors, and an earlier draft of this spec said it did.** That was
wrong. `corsMiddleware` is mounted path-less at `engine/app.ts:397`, before every route including the socket route,
and a path-less `.use` in Hono matches everything, so a WebSocket upgrade runs the same middleware as plain HTTP. It
refuses identically for both: `403 forbidden host` unless the `Host` is a loopback authority, and `403 forbidden
origin` unless `originAllowed` (`lib/cors.ts:23`) accepts the `Origin` — which it does for any loopback origin on any
port, for any origin in the engine's `allowedOrigins`, and for a request carrying no `Origin` at all. So a scripted
browser may serve its page from any loopback origin, on any port, over both doors. What actually differs is only
_when_ an untrusted caller is turned away, not from where: `makeEngineGate` answers 401 to an untrusted non-upgrade
request but lets an untrusted upgrade through, which is why a post-open `auth.trust` exists at all. The runbook
carries this with its line numbers.

## Done when

- A scripted browser or a CI run reaches a signed-in widget with one documented command and no human minting a code.
- Nothing changes for a person: the code, the magic link, and the dock behave exactly as they do.
- A granted token is refused engine-caller procedures, and the test proves it rather than asserting it.
- The engine's bind is pinned to loopback by a test.
- `docs/agents/dev-server.md` carries the runbook: start the server, grant, seed, drive, revoke.

## Tests

Every one of these goes through the rpc, the CLI, or the config — no test-only door.

1. A fresh browser context holding only a granted token in `localStorage` reaches the widget signed in, with no code
   minted.
2. The same token is refused `auth.issueCode` with `FORBIDDEN`, while the agent token is not.
3. `auth.grantBrowser` from a caller holding no token at all is refused `UNAUTHORIZED` — by the gate, before the
   handler runs, so `context.engineCaller` never gets a say. Measured: an earlier draft of this list expected
   FORBIDDEN here and the test written to it failed.
4. A granted token revoked by `conciv auth revoke <id>` closes the live socket and the next load is untrusted.
5. The engine listens on `127.0.0.1` and not on a routable interface.
6. A granted browser cannot mint another grant: a caller holding a granted token is refused `auth.grantBrowser`
   with FORBIDDEN, on both the connect-URL shape and the shape admitted afterwards by `auth.trust`. Without this one
   leaked token is a token factory, and revoking the row you know about accomplishes nothing.
