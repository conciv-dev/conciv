---
'@conciv/backend-plugin-api': patch
'@conciv/backend-defaults': patch
'@conciv/backend-app-api': patch
'@conciv/protocol': patch
'@conciv/harness': patch
'@conciv/types': patch
'@conciv/errors': patch
---

A plugin says which MCP servers its agents need. `ctx.mcp` is opencode's MCP domain, ported: `transform` over an
`McpEditor` (`list`, `get`, `set`, `update`, `remove`), plus `reload` and `list`, with `Mcp.ServerConfig` the tagged
union of a local and a remote server in `@conciv/protocol/schema/mcp`. conciv holds no MCP connection of its own, so a
declared server is passed through to the agent CLI's own `--mcp-config` beside `conciv`, which keeps
`--strict-mcp-config`: an agent gets conciv's server plus what plugins declare, never a person's whole MCP
configuration. `set` writes only when the name is free, so the first declaration of a name wins and an entry someone
declared themselves — a `disabled` one included — stands, and `conciv` is reserved. A name is checked before it is
used anywhere, `get` and `list` hand out copies so only `update` can change an entry, and an edit is checked the same
way a declaration is. No configuration reaches a command line: both paths write a `0600` file per launch in the system temp
directory and pass `--mcp-config <path>`, released when the run ends or when the terminal exits
(`TtyCommand.files`), which also takes conciv's own session-id header out of argv. Claude Code is the only harness
that carries declared servers today; a turn on another harness logs a warning naming the servers it dropped. Because a
CLI keys a saved MCP authorization by a server's name and headers together, a server it cannot authorize yields no
tool and no error, so the engine now reads the agent's own tool list at the start of each run and fails the run with
`ai.MCP_SERVER_MISSING` when a declared server contributed none.
