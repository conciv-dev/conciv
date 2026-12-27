# @conciv/plugin-design-experimental

The interface surface of the conciv design plugin: the types, schemas and service shapes the plugin's engine and
browser parts agree on. The package is private and unpublished; it holds no plugin entry and no UI. Its only export
today is the kind marker `DesignExperimental`; the interfaces land on top of it.

The design this package implements is `docs/specs/design-plugin-interfaces.md`.

## Invariants

- `build` is `tsdown` only: one node entry, `src/index.ts`, with declarations.
- The package ships no CSS, so it has no `build:css` step and no `uno.config.ts`.
- The package is private (`"private": true`, no `publishConfig`, no `files`): nothing here is published to npm and a
  change to it takes no changeset.

## Options

- `figmaDesktopServer` (boolean, default `false`): read designs from the Figma desktop app's Dev Mode MCP server on
  `http://127.0.0.1:3845/mcp` instead of the REST API, for the document the user has open. The server is only used
  when the handshake identifies Figma's own Dev Mode server, and the REST API answers whenever it cannot; both the
  choice and every fallback are log lines. When the server drops the session it issued — Figma restarting is the
  ordinary cause — the next call opens another session and runs again, once, and says so in a log line. When
  the server answers but its code tool stays mute, the text, fills and auto-layout it would have supplied are
  taken from the design the store already holds for that file and node, and the answer says they came from
  there; with nothing in the store they stay unread, with the reason.
- `figmaDesktopServerUrl` (string, default `http://127.0.0.1:3845/mcp`): where that server listens, for a Figma
  listening on another port or reached through a forward.
- `figmaMcp` (boolean, default `false`): read designs through Figma's hosted MCP at
  `https://mcp.figma.com/mcp`. It asks for two readers of that server, and neither is required for the other.
  The engine's own reader needs a saved Figma MCP access token with the `mcp:connect` scope and falls back to the
  REST API without one, in a log line. The agent's reader needs nothing saved in conciv: the plugin declares the
  server through `ctx.mcp`, conciv passes it to the agent's CLI, and the CLI connects it with the authorization it
  already holds. Leave the option off (the default) and nothing is declared, so an agent is given no Figma server.
- `figmaMcpUrl` (string, default `https://mcp.figma.com/mcp`): where that server listens. It moves the engine's own
  reader only; the declared server always names Figma's hosted address, because that is the address the agent CLI's
  saved authorization belongs to.

## The declared Figma MCP server

The plugin declares the server under the name `plugin:figma:figma` with the header
`X-Figma-Plugin-Bundle: figma_prod@2_2_211` (`src/figma/agent-mcp.ts`, which reuses the header name and bundle the
engine's own client already sends). Both are Claude Code's own internals, and conciv matches them rather than
choosing them: Claude Code keys a saved MCP authorization by a server's name and its headers together, so a server
passed through under any other name reuses no authorization and the agent silently gets no Figma tool. They can
change whenever Claude Code updates. When they drift, the agent has no `mcp__plugin_figma_figma__*` tool and the
run fails with `ai.MCP_SERVER_MISSING` instead of pairing a page against a design it never read; that failure is the
signal to read the current pair out of Claude Code and update the two constants here. This package is the only place
in the repo where those two strings may appear: neither belongs in core or in `packages/harness/`.

Figma refuses conciv as an MCP client of its own (`https://api.figma.com/v1/oauth/mcp/register` answers 403 to
dynamic client registration), which is why the agent's own authorization is the way in and why the engine-side
reader needs a token pasted in by hand.
