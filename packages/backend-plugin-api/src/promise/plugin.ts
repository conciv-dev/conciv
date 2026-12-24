import type {BundlerHook} from '../hooks.js'
import type {ExperimentalGenerateApi} from './generate.js'
import type {RpcCallOptions} from '@conciv/client'
import type {PluginInfo} from '@conciv/client'
import type {App} from '../app.js'
import type {PluginOptions} from '@conciv/protocol/options'
import type {Info, PublicRef} from '@conciv/protocol/schema/location'
import type {AgentDomain} from './agent.js'
import type {BundlerDomain} from './bundler.js'
import type {EventDomain} from './event.js'
import type {CredentialDomain, IntegrationDomain} from './integration.js'
import type {ModelDomain} from './model.js'
import type {PermissionDomain} from './permission.js'
import type {RpcDomain} from './rpc.js'
import type {Servers} from '@conciv/client'
import type {SessionDomain} from './session.js'
import type {JobDomain} from './job.js'
import type {LogsDomain} from './logs.js'
import type {SkillDomain} from './skill.js'
import type {StorageDomain} from './storage.js'
import type {ToolDomain} from './tool.js'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type {BrowserTab, BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import type {Log as EvlogLog} from 'evlog'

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
  /**
   * The plugin's bundler side, from `defineBundlerHook`. Its `transform`, `resolveId` and `load` run in Node, inside
   * the bundler; the function it hands to `ctx.inject` runs in the host page's own module graph, before the app's code
   * and before React, for page-wide hooks that must exist before the host page's own code reads them. The build lifts
   * that function out of this file into the half the page loads, and the runtime never calls the value. `enforce`
   * orders the injected functions as Vite orders plugins: every `pre`, then those without, then every `post`.
   *
   * @example
   * ```ts
   * export default Plugin.define({
   *   id: "deploy",
   *   hooks: defineBundlerHook((ctx) => ctx.inject(() => void install())),
   *   async setup(ctx) {},
   * })
   * ```
   */
  readonly hooks?: BundlerHook
  readonly enforce?: 'pre' | 'post'
  readonly setup: (context: Context) => Promise<Cleanup | void> | Cleanup | void
}

export function define(plugin: Plugin): Plugin {
  return plugin
}
