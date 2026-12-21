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
