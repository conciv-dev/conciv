import type {App} from '../app.js'
import type {McpDomain} from './mcp.js'
import type {RpcDomain} from './rpc.js'
import type {JobDomain} from './job.js'
import type {LogsDomain} from './logs.js'
import type {ToolDomain} from './tool.js'
import type {Log as EvlogLog} from 'evlog'
import type {AgentDomain} from './agent.js'
import type {EventDomain} from './event.js'
import type {ModelDomain} from './model.js'
import type {Servers} from '@conciv/client'
import type {SkillDomain} from './skill.js'
import type {PluginInfo} from '@conciv/client'
import type {BundlerDomain} from './bundler.js'
import type {SessionDomain} from './session.js'
import type {StorageDomain} from './storage.js'
import type {RpcCallOptions} from '@conciv/client'
import type {PermissionDomain} from './permission.js'
import type {ExperimentalGenerateApi} from './generate.js'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type {PluginOptions} from '@conciv/protocol/options'
import type {Info, PublicRef} from '@conciv/protocol/schema/location'
import type {CredentialDomain, IntegrationDomain} from './integration.js'
import type {BrowserTab, BrowserTabList} from '@conciv/protocol/schema/browser-tab'

export interface Context {
  readonly app: App | undefined
  readonly location: Info
  readonly options: PluginOptions
  readonly agent: AgentDomain
  readonly bundler: BundlerDomain
  readonly credential: CredentialDomain
  readonly event: EventDomain
  readonly experimental: {
    /** @remarks Not implemented yet. Always undefined in this version. */
    readonly generate: ExperimentalGenerateApi | undefined
  }
  readonly integration: IntegrationDomain
  readonly mcp: McpDomain
  readonly model: ModelDomain
  readonly permission: PermissionDomain
  readonly plugin: {
    readonly list: (requestOptions?: RpcCallOptions) => Promise<{location: PublicRef; data: PluginInfo[]}>
  }
  readonly rpc: RpcDomain
  readonly browserTabs: BrowserTabDomain
  readonly job: JobDomain
  readonly logs: LogsDomain
  /**
   * The plugin's logger. A line logged while the plugin handles an event (`event.on`), a tool call or an rpc call is
   * an entry of that work's unit; any other line is its own row. The engine keeps only lines at its `logs.level` and
   * masks them when its `logs.redact` is on. Log a constant sentence and put the data in fields.
   *
   * @example
   * ```ts
   * ctx.log.error({message: 'the sync failed', error})
   * ```
   */
  readonly log: EvlogLog
  readonly session: SessionDomain
  readonly skill: SkillDomain
  readonly storage: StorageDomain
  readonly tool: ToolDomain
  readonly servers: Servers
}

export interface BrowserTabDomain {
  /** @remarks Every open page, the visible ones first, each group by the last focused. */
  readonly list: () => Promise<BrowserTabList>
  /** @remarks The open page with that id; rejects `tab.UNKNOWN`. */
  readonly byId: (tabId: BrowserTabId) => Promise<BrowserTab>
}

export type Cleanup = () => Promise<void> | void

export interface Plugin {
  readonly id: string
  readonly setup: (context: Context) => Promise<Cleanup | void> | Cleanup | void
}

export function define(plugin: Plugin): Plugin {
  return plugin
}
