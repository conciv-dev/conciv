import type * as Location from '@conciv/protocol/schema/location'
import type * as Mcp from '@conciv/protocol/schema/mcp'
import type {Effect, Types} from 'effect'
import type {Transform} from './registration.js'

/**
 * @remarks The declared MCP servers of this engine. conciv holds no MCP connection: a declared server is passed
 * through to the agent CLI, which connects it and owns its authorization. `set` declares a name once — on a name
 * another plugin declared it fails that plugin — so guard with `get` to leave an existing server, a disabled one
 * included, alone; `conciv` is reserved.
 */
export interface McpEditor {
  list(): readonly [string, Types.DeepMutable<Mcp.ServerConfig>][]
  get(name: string): Types.DeepMutable<Mcp.ServerConfig> | undefined
  set(name: string, config: Mcp.ServerConfig): void
  update(name: string, update: (config: Types.DeepMutable<Mcp.ServerConfig>) => void): void
  remove(name: string): void
}

/**
 * @remarks `list` never answers `connected`: conciv never learns a CLI's connection state, so a server reads
 * `disabled` or `pending`. `reload` re-runs the declarations; an agent reads them when its CLI starts, so a change
 * reaches the next run, not the running one.
 */
export interface McpDomain {
  readonly list: (input?: {
    readonly location?: {readonly directory?: string | undefined} | undefined
  }) => Effect.Effect<{readonly location: Location.PublicRef; readonly data: ReadonlyArray<Mcp.Server>}, unknown>
  readonly transform: Transform<McpEditor>
  readonly reload: () => Effect.Effect<void>
}
