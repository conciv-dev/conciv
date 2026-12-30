# Standing in front of Figma's MCP

Three shapes were considered for putting conciv between the agent and Figma. Two are dead for reasons
that are now measured rather than argued. The third — a route on our own Hono engine that relays
Figma's `WWW-Authenticate` challenge and forwards the client's own bearer — survived the test that was
meant to kill it, and now rests on a second question that the MCP specification answers against it. No
proxy, route or server was built. The two throwaway measurement scripts
that produced the evidence below are quoted in full at the end of this record.

## Verdict first

**The decisive measurement passed.** Claude Code 2.1.358 accepts a 401 whose `resource_metadata` points
at an origin other than the server it is talking to, and it chases that pointer all the way to the third
party's authorization server. The idea is not killed at step one.

**The next step is where it dies, if it dies.** The MCP authorization specification requires the client
to request its token for _the server it is talking to_ — us — and requires Figma to reject any token not
issued for Figma. It forbids in as many words the exact move the shape depends on: "The MCP server
**MUST NOT** pass through the token it received from the MCP client." Whether Claude Code and Figma
enforce that in practice is unmeasured, and it is the one thing worth measuring next. It needs a browser
consent step, which a headless spike cannot drive.

So: do not build it yet, and do not discard it. One more measurement decides it.

## The shape

A route on conciv's own Hono engine, beside `packages/backend-defaults/src/engine/api/mcp.ts`, that
forwards to `mcp.figma.com`. `plugin:figma:figma` is then declared as `{type: 'remote', url: <our
engine>/…}` instead of Figma's URL. The CLI connects to us, we answer 401 with Figma's challenge
verbatim, the CLI runs OAuth against _Figma's_ authorization server, and sends us the resulting bearer,
which we forward unchanged.

No CA, no TLS interception, no environment variable, no conciv-held credential. conciv becomes a hop
that sees every call and its arguments.

## Measurement 1 — cross-origin `resource_metadata` is followed (PASSES)

The 401 relay below answers every request on `127.0.0.1:3107` with Figma's
challenge, copied byte for byte from the real server:

```
HTTP/1.1 401 Unauthorized
www-authenticate: Bearer resource_metadata="https://mcp.figma.com/.well-known/oauth-protected-resource",
                  scope="mcp:connect",
                  authorization_uri="https://api.figma.com/.well-known/oauth-authorization-server"
```

The `CONNECT` logger below is an HTTP proxy on `127.0.0.1:3097` that logs
every tunnel it opens. The CLI was run with that proxy in `HTTPS_PROXY`, with only the relay declared,
and `--strict-mcp-config`.

What the relay saw the CLI send — protocol probe, then handshake, both unauthenticated:

```
POST /mcp no-authorization body={"jsonrpc":"2.0","id":"server-discover-probe-1","method":"server/discover",
  "params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28", ...
POST /mcp no-authorization body={"method":"initialize","params":{"protocolVersion":"2025-11-25",
  "capabilities":{"roots":{"listChanged":true},"elicitation":{"form":{},"url":{}}},
  "clientInfo":{"name":"claude-code", ...
```

What the proxy saw next:

```
09:48:19.019Z CONNECT mcp.figma.com:443      <- fetched the cross-origin resource metadata
09:48:19.304Z CONNECT api.figma.com:443      <- then Figma's authorization server
```

The CLI was talking to `127.0.0.1:3107`, was told the resource metadata lived at `mcp.figma.com`, and
went there. It did not reject the mismatch at that step, and it proceeded to Figma's authorization
server. That is the behaviour the shape needs, measured against the real CLI rather than reasoned about.

Two incidental findings from the same run. The CLI speaks the `2026-07-28` revision via a
`server/discover` probe before falling back to an `initialize` at `2025-11-25`, so a forwarder must pass
an unknown method through rather than switch on a closed set. And `~/.claude.json` carries a
server-side feature flag `tengu_mcp_local_oauth_blocked_hosts`, today
`["microsoft365.mcp.claude.com", "gmail.mcp.claude.com", "gcal.mcp.claude.com"]`. Figma is not on it,
but the mechanism means this behaviour can be withdrawn per host by a flag conciv does not control.

## Where it dies, if it dies

The spike's premise is that the CLI mints a token for Figma and hands it to us. The specification says
otherwise, in four places, all MUSTs:

- `resource` "**MUST** identify the MCP server that the client intends to use the token with" and
  "**MUST** use the canonical URI of the MCP server". The server the client intends to use is _us_, so a
  conforming client asks Figma's authorization server for a token bound to our engine's URL, not to
  `https://mcp.figma.com/mcp`.
- "MCP clients **MUST NOT** send tokens to the MCP server other than ones issued by the MCP server's
  authorization server."
- "MCP servers **MUST** validate that access tokens were issued specifically for them as the intended
  audience" and "**MUST NOT** accept or transit any other tokens." Figma, as the resource server, is
  required to reject a token whose audience is our engine.
- And, exactly on the nose: "If the MCP server makes requests to upstream APIs … The MCP server **MUST
  NOT** pass through the token it received from the MCP client."

Figma publishes the canonical identifier that this turns on:

```json
{
  "resource": "https://mcp.figma.com/mcp",
  "authorization_servers": ["https://api.figma.com"],
  "scopes_supported": ["mcp:connect"]
}
```

Its authorization server advertises dynamic registration
(`https://api.figma.com/v1/oauth/mcp/register`), `S256` PKCE, and the single scope `mcp:connect`. It does
**not** advertise `resource_indicators_supported`, which cuts both ways: an authorization server that
ignores `resource` may hand out a token that works anywhere, and one that honours it will bind the token
to whatever the client asked for, which is our URL.

The specification also names this pattern by its own name. Under "Confused Deputy Problem": "MCP proxy
servers using static client IDs **MUST** obtain user consent for each dynamically registered client
before forwarding to third-party authorization servers."

**So the honest reading is:** step one passed because the client followed a pointer, which is cheap and
unvalidated. The expensive validation happens at the token, and the specification puts three MUSTs
between us and a working forward. The measurement that settles it — run the consent flow in a browser
and inspect the `resource` parameter the CLI sends and whether Figma accepts the resulting bearer when we
relay it — needs a human at a browser for one minute. It is the only thing standing between this record
and a yes or a no.

## What the hop can see — measured

The relay captured complete request bodies, unprompted: the `server/discover` probe with its `_meta`,
and the `initialize` params with the client's declared capabilities. Reading the body did not prevent
answering. So a hop does get what an MCP-layer proxy would not: every `tools/call` with its full
arguments, which is the thing conciv cannot see today.

## Not measured, and what to measure

- **Streaming.** Our MCP endpoint answers SSE. A forward must stream rather than buffer:
  `get_design_context` payloads run to tens of kilobytes and screenshots are larger. Hono can return the
  upstream `Response` body as a stream; what is unverified is whether reading the request body for
  observation interferes with that, and whether any middleware in our engine buffers responses.
- **`Mcp-Session-Id` in both directions.** Streamable HTTP mints the id on `initialize` and expects it
  echoed on every later request. The hop must pass it out and back untouched. Our existing client already
  shows what happens when a session is lost — `-32002` handled in `refused()` and `reopened()` in
  `packages/plugins/design-experimental/src/figma/mcp-server.ts` — and a hop inherits that with the extra
  problem that the agent's own session survives a reopen and must not learn of it.
- **Server-initiated messages.** `notifications/tools/list_changed` arrives on a separate `GET` stream. A
  request/response forward never opens it and the agent's tool list silently goes stale.

## The cost, honestly

The engine goes on the path of every Figma call the agent makes.

- **When the engine is slow**, every Figma call is slow, and `get_design_context` is already the tool that
  "answered once in 1.2 seconds and then stopped answering at all for the same node, on the same document,
  for minutes" (`docs/specs/design-plugin-interfaces.md:1196`). Our latency is added to a call that is
  already the flaky one.
- **When the engine restarts**, the CLI's connection to it drops mid-run. The CLI holds a token minted
  against our URL; whether it re-authorizes cleanly or asks the user again is unmeasured.
- **When the project has no engine running**, `plugin:figma:figma` points at nothing and Figma stops
  working entirely — where today the CLI talks to Figma directly and does not care whether conciv is up.
  This is the sharpest cost: it converts an independent capability into one that depends on us.
- **We hold no token, but we handle one.** The bearer passes through our process and must never be
  logged. `AGENTS.md` already forbids logging credentials; a hop makes that rule load-bearing rather than
  precautionary.

The blast radius is smaller than the `HTTPS_PROXY` shape's, which puts us on the path of _every_ request
the CLI makes including its own API traffic, and larger than shape D's, which adds a server without
removing one.

## Alternatives, and why they rank below it

**`HTTPS_PROXY` with our own CA.** Measured and viable, and worse. The CLI does honour the proxy
variables, for its own API traffic and for MCP alike — the same run logged `CONNECT api.anthropic.com:443`,
`CONNECT mcp.figma.com:443` and `CONNECT api.figma.com:443` through our proxy, so Node's `fetch` in this
CLI is dispatched through a proxy agent rather than ignoring the environment. It needs TLS termination
with a CA scoped to the spawned process, and it puts conciv on the path of every request the CLI makes,
not only Figma's. It is the fallback if the Hono hop fails on the token question.

**Shape D — declare a second server of our own beside `plugin:figma:figma`.** Serves the four desktop
reads under our own name, points `instead.mcp` at it (`figma/design-source.ts:70`,
`figma/mcp-payload.ts:97` already name the server and the calls), and leaves Figma's declaration alone.
Removes nothing, needs no token, no hop, no TLS. It steers rather than intercepts: the agent can still
call the remote `get_design_context` itself. This is the safe fallback, and the only shape that is
certainly implementable today.

**Replacing `plugin:figma:figma` with a desktop-only proxy — dead.** The desktop Dev Mode server serves
four tools (`get_metadata`, `get_design_context`, `get_variable_defs`, `get_screenshot`, per our own
`DEV_MODE_TOOLS`); the remote serves about sixty, enumerated from this session's own registration of the
same server. Overriding the declaration and forwarding to `127.0.0.1:3845` removes the other fifty-six
and duplicates nothing.

**Proxying the remainder to `mcp.figma.com` ourselves — dead.** This is where the 401 proof still stands:

```
HTTP/2 401
www-authenticate: Bearer resource_metadata="https://mcp.figma.com/.well-known/oauth-protected-resource",
                  scope="mcp:connect",
                  authorization_uri="https://api.figma.com/.well-known/oauth-authorization-server"
```

conciv would have to hold a Figma bearer for scope `mcp:connect`, store it, refresh it, and sit in front
of every design write the user makes. The Hono hop exists precisely to avoid that, by relaying a token
the client mints rather than minting one ourselves.

## The desktop door is closed right now, and what makes it appear

```
$ lsof -nP -iTCP:3845 -sTCP:LISTEN
(no LISTEN on 3845)
$ curl --max-time 3 -X POST http://127.0.0.1:3845/mcp ...
000   (no answer)
```

It answered at the start of this session (`HTTP 200`, `"serverInfo": {"name": "Figma Dev Mode MCP Server",
"version": "1.0.0"}`) and stopped partway through. `ps` shows `FigmaAgent.app/.../figma_agent` still
running — a helper that outlives the app — and no `Figma.app` main process, and the helper does not hold 3845. The Dev Mode server lives in the desktop app's own process and dies with the window. The door is
not broken; the app is closed. The spec records the sharper constraint
(`docs/specs/design-plugin-interfaces.md:1189`): it "requires the desktop app to be running with the file
open, which an agent on a server does not have."

Static recovery of its tool list is not available either: `grep` over
`/Applications/Figma.app/Contents/Resources/app.asar` finds zero occurrences of `get_design_context`. The
definitions come from the web application loaded into the desktop shell, not from the shell. So the claim
that the desktop server serves exactly four tools remains our own assertion about someone else's server.
The verdict does not turn on it — four or eight, the remote is sixty.

## The existing client cannot be reused from a standalone process

This finding stands whichever shape is built, because it says what _kind_ of software a forwarder is.

**It does not load outside the built package:**

```
Error [ERR_MODULE_NOT_FOUND]: Cannot find module
'.../design-experimental/node_modules/@conciv/backend-plugin-api/dist/effect.js'
imported from '.../design-experimental/src/figma/mcp-server.ts'
```

Node runs the TypeScript; what it cannot resolve is `@conciv/backend-plugin-api/effect`, pointing at a
`dist/` a fresh worktree has not built. A server spawned per run should not depend on a workspace build
before it can speak. (A Hono route inside the engine does not have this problem, which is a point in its
favour.)

**The surface is the wrong shape for a forwarder.** `FigmaMcp` exposes one method:

```ts
readonly call: (tool: McpTool, node: string) => McpAnswer
```

It cannot answer `tools/list` — `serves` is a hardcoded array of four names, not a question asked of the
server. It cannot pass arbitrary arguments — `nodeArguments` fixes the argument object to `{nodeId,
clientLanguages, clientFrameworks}`. It cannot return MCP content — `McpAnswer` is `readonly string[]`,
and `carried()` keeps an image part's `data` while throwing away its `mimeType`, the one field a
forwarded `get_screenshot` must preserve. And `McpTool` is a closed union of four literals, so a tool
Figma adds tomorrow is unreachable by construction — which the `server/discover` probe above shows is a
live concern, since even the _method_ set moves.

Reusable is the knowledge, not the code: `refused()`/`reopened()` handle `-32002` and `-32000` the way any
long-lived forwarder must, and `ReplySchema` is the right model of a reply including image parts. Twenty
lines to copy, not a module to import.

The module is a _reader_ of a design source, shaped tightly around the four calls a FOM needs. That
tightness is right for its job and wrong for a forwarder, which is a sign that a forwarder is a different
piece of software rather than an extension of this one.

## Observation needs none of this

conciv already records every tool call the agent makes, by name, with its arguments, in its own store.
`chat_messages.message_json` carries `toolCalls[].function.{name, arguments}`, and
`packages/backend-defaults/src/transcript.ts:14` strips `/^mcp__.+?__/` off names on the way in.

Counted across the two design-experimental projects on this machine:

```
aidx-design-exp/apps/examples/tanstack-start      aidx-design-exp/apps/examples/design-playground
   54  design_get                                     300  execute_typescript
   43  execute_typescript                              42  design_query
    5  design_query                                    23  design_check
    4  tanstack_detect                                 16  design_get
    2  Bash                                             2  page_eval
    2  wait_jobs                                        2  skill
    2  page_route                                       1  design_components
    1  design_check                                     1  page_route
    1  viewport_set
```

Every call, with its arguments, already in a queryable store — no proxy, no hop, no token, no port.

One honest gap in this evidence: **zero `mcp__*` calls appear in any stored run.** In these sessions the
agent reached for conciv's own `design_get` rather than Figma's MCP, so the channel is proven to carry
tool names and arguments but has no recorded Figma MCP call in it to confirm that path end to end. That
is worth one deliberate run to settle, and it is far cheaper than anything else in this record.

If the goal is to _measure_ which Figma tools an agent reaches for, it is already met. The hop is worth
building only for the other half of the goal — shaping what comes back, expanding instances ourselves
before the agent sees the design.

## What to do next, in order

1. **Settle the token question.** One run with a browser: let the CLI complete consent against Figma
   through the relay, capture the `resource` parameter it sends, and see whether Figma accepts the
   relayed bearer. This is a yes-or-no on the whole shape and needs a human for about a minute.
2. **One deliberate run** with the Figma MCP declared and a design task, to confirm `mcp__*` calls land in
   `chat_messages` as expected. Closes the observation case outright.
3. **Only then** decide between the hop and shape D. If (1) says no, shape D is the recommendation and
   `HTTPS_PROXY` is the thing to weigh against it.

## The measurement scripts

Both were throwaway, dependency-free Node scripts, run once for the measurements above and then stopped
by pid. They are kept here rather than in a file so that nothing unreferenced sits in the repo; paste
either into a scratch file to reproduce a measurement. Ports 3097 and 3107 were used and are not held
now; port 3845 was never touched.

The `CONNECT` logger, which showed which hosts the CLI dialled:

```js
import {createServer} from 'node:http'
import {connect} from 'node:net'
import {appendFileSync} from 'node:fs'

const port = Number(process.argv[2] ?? 3097)
const logFile = process.argv[3] ?? '/tmp/connect-logger.log'

const note = (line) => {
  const entry = `${new Date().toISOString()} ${line}\n`
  appendFileSync(logFile, entry)
  process.stderr.write(entry)
}

const server = createServer((request, response) => {
  note(`PLAIN ${request.method} ${request.url}`)
  response.writeHead(502, {'content-type': 'text/plain'})
  response.end('connect-logger forwards CONNECT only\n')
})

server.on('connect', (request, clientSocket, head) => {
  const [host, rawPort] = request.url.split(':')
  const target = Number(rawPort ?? 443)
  note(`CONNECT ${host}:${target}`)
  const upstream = connect(target, host, () => {
    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    if (head?.length) upstream.write(head)
    upstream.pipe(clientSocket)
    clientSocket.pipe(upstream)
  })
  const drop = (why) => (cause) => {
    note(`DROP ${host}:${target} ${why} ${cause?.message ?? ''}`)
    clientSocket.destroy()
    upstream.destroy()
  }
  upstream.on('error', drop('upstream'))
  clientSocket.on('error', drop('client'))
})

server.listen(port, '127.0.0.1', () => note(`LISTEN 127.0.0.1:${port}`))
```

The 401 relay, which answered with Figma's challenge verbatim and logged what the CLI sent:

```js
import {createServer} from 'node:http'
import {appendFileSync} from 'node:fs'

const port = Number(process.argv[2] ?? 3107)
const logFile = process.argv[3] ?? '/tmp/relay-401.log'

const FIGMA_CHALLENGE =
  'Bearer resource_metadata="https://mcp.figma.com/.well-known/oauth-protected-resource", scope="mcp:connect", authorization_uri="https://api.figma.com/.well-known/oauth-authorization-server"'

const note = (line) => {
  const entry = `${new Date().toISOString()} ${line}\n`
  appendFileSync(logFile, entry)
  process.stderr.write(entry)
}

createServer((request, response) => {
  const auth = request.headers.authorization
  const seen = auth === undefined ? 'no-authorization' : `authorization=${auth.slice(0, 24)}...`
  let body = ''
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    note(`${request.method} ${request.url} ${seen} body=${body.slice(0, 200)}`)
    response.writeHead(401, {'www-authenticate': FIGMA_CHALLENGE, 'content-type': 'text/plain'})
    response.end('Unauthorized\n')
  })
}).listen(port, '127.0.0.1', () => note(`LISTEN 127.0.0.1:${port}`))
```
