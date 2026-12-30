import type {App} from '../app.js'
import type {EvlogError} from 'evlog'
import type {McpDomain} from './mcp.js'
import type {RpcDomain} from './rpc.js'
import type {JobDomain} from './job.js'
import type {LogsDomain} from './logs.js'
import type {ToolDomain} from './tool.js'
import type {Servers} from '@conciv/client'
import type {AgentDomain} from './agent.js'
import type {EventDomain} from './event.js'
import type {ModelDomain} from './model.js'
import type {SkillDomain} from './skill.js'
import type {BundlerDomain} from './bundler.js'
import type {SessionDomain} from './session.js'
import type {StorageDomain} from './storage.js'
import type {PermissionDomain} from './permission.js'
import type {LogSettings} from '@internal/log/server'
import type {ChildProcessSpawner} from 'effect/process'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type {Effect, FileSystem, Path, Scope} from 'effect'
import type {PluginOptions} from '@conciv/protocol/options'
import type * as Location from '@conciv/protocol/schema/location'
import type * as PluginSchema from '@conciv/protocol/schema/plugin'
import type {CredentialDomain, IntegrationDomain} from './integration.js'
import type {BrowserTab, BrowserTabList} from '@conciv/protocol/schema/browser-tab'

export {PREAMBLE} from './bundler.js'
export type {BundlerCode, BundlerDomain, BundlerEditor, BundlerHookOptions, BundlerHooks, SourceMap} from './bundler.js'
export type {IntegrationMethodRegistration} from './integration.js'
export type {LogsDomain} from './logs.js'
export type {Registration, Transform} from './registration.js'

export interface Context {
  readonly app: App
  readonly location: Location.Info
  readonly options: PluginOptions
  readonly agent: AgentDomain
  readonly bundler: BundlerDomain
  readonly credential: CredentialDomain
  readonly event: EventDomain
  readonly experimental: {
    readonly generate: undefined
  }
  readonly integration: IntegrationDomain
  readonly mcp: McpDomain
  readonly model: ModelDomain
  readonly permission: PermissionDomain
  readonly plugin: {
    readonly list: (input?: {
      readonly location?: {readonly directory?: string | undefined} | undefined
    }) => Effect.Effect<
      {readonly location: Location.PublicRef; readonly data: ReadonlyArray<PluginSchema.Info>},
      unknown
    >
  }
  readonly rpc: RpcDomain
  readonly browserTabs: BrowserTabDomain
  readonly job: JobDomain
  readonly logs: LogsDomain
  readonly session: SessionDomain
  readonly skill: SkillDomain
  readonly storage: StorageDomain
  readonly tool: ToolDomain
  readonly servers: Servers
}

export interface BrowserTabDomain {
  /** @remarks Every open page, the visible ones first, each group by the last focused. */
  readonly list: () => Effect.Effect<BrowserTabList, EvlogError>
  /** @remarks The open page with that id; fails `tab.UNKNOWN`. */
  readonly byId: (tabId: BrowserTabId) => Effect.Effect<BrowserTab, EvlogError>
}

export type Services =
  | Scope.Scope
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner
  | LogSettings.Interface

export interface Plugin<R = Scope.Scope, E extends Error = never> {
  readonly id: string
  readonly effect: (context: Context) => Effect.Effect<void, E, R>
}

export function define<R = Scope.Scope, E extends Error = never>(plugin: Plugin<R, E>) {
  return plugin
}
