# Standing in front of Figma's MCP

A spike asked whether conciv could put its own MCP server between the agent and Figma, so that the
agent's Figma calls pass through us. The answer arrived before any proxy was written, from four facts
about the seam. No proxy code exists in this branch, and none should.

The short version: the shape the spike described — override `plugin:figma:figma` and forward it to the
desktop server on `127.0.0.1:3845` — would take fifty-six tools away from the agent and would only work
while the maintainer's Figma window is open. It should not be built. A different shape, declaring our
proxy _beside_ the Figma server and steering the four reads to it through the `instead` field conciv
already emits, takes nothing away and costs almost nothing; it is the one worth a second spike. It
steers rather than intercepts, and that distinction is the honest limit of what conciv can do here.

## What the seam actually is

`claudeMcpArgs` in `packages/harness/src/claude/args.ts:65` launches the CLI with:

```
['--mcp-config', path, '--strict-mcp-config']
```

and `mcpServerConfig` writes that file from conciv's own declarations plus the `conciv` server itself.
So inside a conciv run the agent sees the MCP servers conciv declared, and the CLI is told to ignore
every other config source. conciv owns that list. The guard in `declareFigmaAgentMcp`
(`packages/plugins/design-experimental/src/figma/agent-mcp.ts:11`):

```ts
if (editor.get(FIGMA_AGENT_MCP_NAME)) return
```

guards against _another conciv plugin_ having claimed the name, which is what the plugin API documents
(`packages/backend-plugin-api/src/effect/mcp.ts`: "`set` declares a name once — on a name another plugin
declared it fails that plugin"). It is not a guard against the user's own CLI config, because under
`--strict-mcp-config` the user's own config is not in play.

That corrects the first thing I expected to find. The declaration is not a fallback for users who lack a
Figma MCP; within a conciv run it is the Figma MCP. Overriding it is technically possible. The reason not
to is what it would cost.

One thing this does not settle: whether `--strict-mcp-config` also suppresses MCP servers contributed by
CLI _plugins_, as distinct from config files. The tool list in this session carries
`mcp__plugin_figma_figma__*`, which comes from a Claude Code plugin rather than from conciv. If strict
config does not suppress plugin servers, a conciv run could end up with two servers under one name, and
which one wins is unestablished. Worth one check before any shape is built on top of this.

## The two doors serve different tool sets

**The remote door, `mcp.figma.com`.** Sixty tools, taken from this session's own registration of the same
server:

```
add_code_connect_map            get_context_for_code_connect   save_file_version
create_branch                   get_design_context             search_design_system
create_custom_skill             get_figjam                     send_code_connect_mappings
create_generative_plugin        get_generative_plugin          send_code_to_figma
create_new_file                 get_interaction_context        send_feedback
create_session                  get_libraries                  set_comment_resolved_state
create_shader                   get_library_guidelines         update_generative_plugin
download_assets                 get_metadata                   update_library_guidelines
edit_custom_skill               get_motion_context             update_shader
export_video                    get_screenshot                 upload_assets
generate_diagram                get_shader                     use_figma
generate_figma_design           get_variable_defs              weave_build_workflow
generate_image                  html_to_figma                  weave_cancel_tool_run
generate_vector_illustration    list_file_shaders              weave_find_model
get_code_connect_map            list_generative_plugins        weave_get_model_run_output
get_code_connect_suggestions    list_library_guidelines        weave_get_node_catalog
get_comments                    list_shaders                   weave_get_tool_inputs
                                                               weave_get_tool_run_output
                                                               weave_get_workflow
                                                               weave_list_tools
                                                               weave_request_report
                                                               weave_run_model
                                                               weave_run_tool
                                                               weave_search_workspace
                                                               weave_upload_asset
                                                               whoami
```

**The desktop door, `127.0.0.1:3845/mcp`.** Our `DEV_MODE_TOOLS` names four: `get_metadata`,
`get_design_context`, `get_variable_defs`, `get_screenshot`. **This is the one claim in this record that
is not verified by a run.** See "The measurement still owed" below.

All four desktop tools also appear in the remote set. So an override that forwards everything to 3845
removes fifty-six tools and duplicates nothing. It is strictly a subtraction.

## The remote door needs the user's Figma authorization, and says so

An unauthenticated handshake against `https://mcp.figma.com/mcp`:

```
HTTP/2 401
www-authenticate: Bearer resource_metadata="https://mcp.figma.com/.well-known/oauth-protected-resource",
                  scope="mcp:connect",
                  authorization_uri="https://api.figma.com/.well-known/oauth-authorization-server"

Unauthorized
```

So the plugin API's claim — "conciv holds no MCP connection: a declared server is passed through to the
agent CLI, which connects it and owns its authorization" — is not a preference here. For the remote door
it is the only arrangement that works without conciv holding a Figma OAuth bearer for scope
`mcp:connect`. A proxy that forwarded the other fifty-six tools would have to hold that token, store it,
refresh it, and sit in the middle of every design write the user makes. That is a trust position conciv
has deliberately not taken, and nothing about the desktop door's missing token weakens the argument for
the remote one.

## The desktop door is not open right now, and what makes it appear

At the start of this session it answered: `HTTP 200`, `"serverInfo": {"name": "Figma Dev Mode MCP
Server", "version": "1.0.0"}`. It stopped answering partway through:

```
$ lsof -nP -iTCP:3845 -sTCP:LISTEN
(no LISTEN on 3845)

$ curl --max-time 3 -X POST http://127.0.0.1:3845/mcp ...
000   (no answer)
```

What changed is the Figma desktop application. `ps` shows `FigmaAgent.app/Contents/MacOS/figma_agent`
still running — a helper daemon that outlives the app — and no `Figma.app` main process. The helper does
not hold 3845. So the Dev Mode MCP server lives in the Figma desktop app's own process and dies when the
window closes. The door is not broken; the app is closed.

Two further conditions matter for anything built on it, and neither is satisfied by the app merely
running. `/Users/omri/Library/Application Support/Figma/settings.json` carries
`installedMcpClients: []` and `mcpAllowedDirectoriesByUser: {}` but no enable flag, so the server
appears to be on by default in this version rather than toggled per machine. And the spec already
records the sharper constraint (`docs/specs/design-plugin-interfaces.md:1189`): it "requires the desktop
app to be running with the file open, which an agent on a server does not have."

Static recovery of the tool list from the app bundle does not work either: `grep` over
`/Applications/Figma.app/Contents/Resources/app.asar` finds zero occurrences of `get_design_context`.
The tool definitions are served by the web application loaded into the desktop shell, not by the shell,
so they are not on disk in a form worth chasing for a spike.

## The existing client cannot be reused from a standalone process

The instruction was to reuse `Client` + `StreamableHTTPClientTransport` from
`packages/plugins/design-experimental/src/figma/mcp-server.ts` rather than rewrite them. It cannot be
reused as-is, for two reasons, and the second is the more interesting one.

**It does not load outside the built package.** A spike process importing the module directly:

```
Error [ERR_MODULE_NOT_FOUND]: Cannot find module
'.../design-experimental/node_modules/@conciv/backend-plugin-api/dist/effect.js'
imported from '.../design-experimental/src/figma/mcp-server.ts'
```

Node runs the TypeScript fine; what it cannot resolve is `@conciv/backend-plugin-api/effect`, which
points at a `dist/` that a fresh worktree has not built. A proxy spawned by `Mcp.LocalConfig.command`
therefore depends on a build of a workspace package before it can speak at all — a startup dependency
that a server the CLI spawns on every run should not have.

**The surface is the wrong shape for a proxy.** `FigmaMcp` exposes exactly one method:

```ts
readonly call: (tool: McpTool, node: string) => McpAnswer
```

A proxy needs four things this cannot give. It cannot answer `tools/list`, because nothing in the module
lists tools; `serves` is a hardcoded array of four names, not a question asked of the server. It cannot
pass arbitrary arguments, because `nodeArguments` fixes the argument object to `{nodeId, clientLanguages,
clientFrameworks}` and nothing else can reach the server. It cannot return MCP content, because
`McpAnswer` is `readonly string[]` — `carried()` keeps an image part's `data` and throws away its
`mimeType`, which is precisely the field a forwarded `get_screenshot` must preserve. And `McpTool` is a
closed union of four literals, so a tool Figma adds tomorrow is unreachable by construction.

What _is_ reusable is the knowledge, not the code: the `-32002`/`-32000` handling in `refused()` and
`reopened()` is the pattern any long-lived forwarder needs, and `ReplySchema` is the right model of the
reply shape including image parts. A proxy would copy those twenty lines rather than import them.

This is a finding about our own seam and it cuts both ways. The module is a _reader_ of a design source,
shaped tightly around the four calls a FOM needs. That tightness is right for its job and wrong for a
proxy, which is a sign that a proxy is a different piece of software, not an extension of this one.

## What a naive forwarder would not survive

Nothing was built, so none of this is measured. It is stated so that a second spike knows what to aim at,
and each item is marked with how it would be established.

- **Sessions.** Streamable HTTP hands back `Mcp-Session-Id` on `initialize` and expects it echoed. A
  forwarder has two sessions to keep straight — the agent's stdio session and the HTTP session to Figma —
  and must not leak one into the other. `mcp-server.ts` already shows the failure this produces in
  practice: `-32002` when Figma drops the session, handled by `reopened()` opening a new client. A proxy
  inherits that, with the extra problem that the agent's session survives a reopen and must not be told.
- **`create_session` ids.** A remote-only tool; irrelevant to a desktop-only proxy, and a hard blocker for
  any proxy that spans both doors, since the session id is minted by the remote server against the user's
  authorization.
- **SSE streaming.** The SDK's transport parses `event: message` / `data: {...}` frames, so a forwarder
  built on `Client` gets this for free and a hand-rolled byte forwarder does not. This is the strongest
  argument for the SDK path over raw forwarding.
- **Screenshots as binary.** `get_screenshot` returns an image content part. `ReplySchema` models it;
  `carried()` discards its `mimeType`. A forwarder must pass the content array through untouched rather
  than through any `string[]` shape.
- **Notifications and `listChanged`.** Server-initiated messages arrive on a separate `GET` stream in
  streamable HTTP. A request/response forwarder never opens it, so `notifications/tools/list_changed`
  never reaches the agent and its tool list silently goes stale. This is the item most likely to be
  skipped in a spike and to matter in production.
- **Process lifetime.** The CLI spawns the server per run and reaps it. A forwarder holding an HTTP
  connection to an app that may close mid-run must answer "Figma went away" as a tool error with a
  readable message, not as a dead pipe.

## The shapes, weighed

**A — override `plugin:figma:figma`, forward everything to 3845.** Dead. Removes fifty-six tools. Also
dies whenever the Figma window closes, taking the four with it, where today the remote server keeps
working. Strictly worse than today on both axes.

**B — proxy the four to 3845, forward the rest to `mcp.figma.com`.** Dead. The 401 above requires conciv
to hold the user's Figma OAuth bearer. That is the trust position conciv has refused, and standing in the
middle of `use_figma`, `send_code_to_figma` and the `weave_*` write tools is a much larger thing to take
on than reading four tools.

**C — declare the proxy as an additional server under our own name.** Alive, and the only shape that
takes nothing away. The agent keeps all sixty remote tools and gains four of ours. The cost is that it
does not intercept: the agent can still reach the remote `get_design_context` directly, and we only shape
the calls that come to us.

**D — C, plus steering through the `instead` field conciv already emits.** This is the shape worth a
second spike, and it is nearly free. `theAgentFetchesIt` in `figma/design-source.ts:70` and
`theAgentCanCall` in `figma/mcp-payload.ts:97` already tell the agent _which server and which calls_ to
make and where to hand the answer back:

```ts
const theAgentFetchesIt = (ref: DesignRef): Instead => ({
  mcp: FIGMA_AGENT_MCP_NAME,
  calls: [...THE_THREE_CALLS],
  ...
})
```

Pointing `instead.mcp` at our proxy's name instead of `plugin:figma:figma` routes the reads conciv asks
for through us, by instruction, while every tool stays where it was. conciv then expands instances itself
on the way through, and sees every call it asked for. What it does not see is a call the agent makes on
its own initiative — that is steering, not interception, and the record should not pretend otherwise.

**E — intercept nothing; answer better than `get_design_context` does.** Also alive, and it is the
existing design. `external_design_get` is already the tool that does this. The spike's motivating failure
— a shallow `get_metadata` read reporting `accounted: 2, nodes: 1, seated: 0` on an eighteen-node design —
is a defect in what our own read returns, not evidence that we need to stand in front of Figma's.

## On measuring which Figma tools the agent reaches for

This was the second motivation, and it does not need a proxy. `packages/backend-defaults/src/transcript.ts:14`
already strips `/^mcp__.+?__/` off tool names arriving in the chat event stream, and
`ChatEventType.TOOL_CALL_START` carries `toolCallName` with `args`. Every MCP call the agent makes passes
through conciv by name with its arguments. A counter over that stream answers "which Figma tools does the
agent reach for" today, with no process to spawn, no port, and no token.

What the transcript does _not_ give is the ability to change the answer. If the goal is measurement, it is
already met and a proxy is unnecessary. If the goal is shaping — expanding instances ourselves before the
agent sees them — that is shape D, and it is worth doing for that reason alone.

## The cost of owning the connection

Should shape D be built, this is what conciv takes on, none of it hypothetical:

- **A process per run.** The CLI spawns it, and it must start without a workspace build (see the seam
  finding above) and exit cleanly when the CLI reaps it.
- **An app that closes.** The desktop server dies with the Figma window. The proxy must say so in a tool
  error the agent can act on, not fail as a transport error.
- **Two conciv instances.** Two worktrees each spawn a proxy; both dial `127.0.0.1:3845`. Nothing
  coordinates them, and the desktop server's behaviour under two clients is unestablished. Note the
  already-recorded flakiness: `get_design_context` "answered once in 1.2 seconds and then stopped
  answering at all for the same node, on the same document, for minutes."
- **A stale port.** Something else on 3845 answers a handshake that is not Figma. `identified()` in
  `mcp-server.ts` already handles exactly this by checking `serverInfo.name` against
  `'figma dev mode'`; a proxy must do the same rather than forward blindly.
- **No authorization, for now.** The desktop door needs no token because it speaks to the document the
  user already has open. That is a property of this door only, and it does not transfer to the remote one.

## The measurement still owed

One claim here is unverified: that the desktop server serves exactly the four tools `DEV_MODE_TOOLS`
names. It cannot be verified while the Figma desktop app is closed, and the app closed partway through
this session. The verdict does not turn on it — whether the desktop door serves four tools or eight, the
remote serves sixty, and shape A subtracts either way — but the number should be measured rather than
trusted, since `DEV_MODE_TOOLS` is our own assertion about someone else's server.

## Verdict

Not worth building as specified, and worth building in one narrower shape.

The spike as described — override `plugin:figma:figma`, forward to 3845 — should not be built at any
size. It cannot stand in front of the tools the agent actually has without removing most of them, and the
only way to keep them is to hold the user's Figma authorization, which is the one thing the plugin API
says conciv does not do and which the 401 shows the remote server genuinely requires.

The narrower shape is worth a spike: a second declared server of our own, serving the four desktop reads,
with `instead.mcp` pointed at it. It removes nothing, needs no token, and gives conciv the thing it
actually wanted — a place to expand instances before the agent sees the design. It should be judged
honestly as steering rather than interception, and it should be built only after the `--strict-mcp-config`
question above is settled and the desktop tool list is measured against a running app.

And the finding that cost the least and is worth the most: measuring which Figma tools an agent reaches
for needs no proxy at all. It is in the transcript already.
