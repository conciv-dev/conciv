import type {BundlerHook} from '../hooks.js'
import type * as Location from '@conciv/protocol/schema/location'
import type * as PluginSchema from '@conciv/protocol/schema/plugin'
import type {Effect, FileSystem, Path, Scope} from 'effect'
import type {ChildProcessSpawner} from 'effect/process'
import type {App} from '../app.js'
import type {PluginOptions} from '@conciv/protocol/options'
import type {Servers} from '@conciv/client'
import type {AgentDomain} from './agent.js'
import type {BundlerDomain} from './bundler.js'
import type {EventDomain} from './event.js'
import type {CredentialDomain, IntegrationDomain} from './integration.js'
import type {ModelDomain} from './model.js'
import type {PermissionDomain} from './permission.js'
import type {RpcDomain} from './rpc.js'
import type {SessionDomain} from './session.js'
import type {JobDomain} from './job.js'
import type {LogsDomain} from './logs.js'
import type {SkillDomain} from './skill.js'
import type {StorageDomain} from './storage.js'
import type {ToolDomain} from './tool.js'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type {BrowserTab, BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import type {EvlogError} from 'evlog'
import type {LogSettings} from '@internal/log/server'

export type {BundlerCode, BundlerDomain, BundlerEditor, BundlerHooks, SourceMap} from './bundler.js'
export type {IntegrationMethodRegistration} from './integration.js'
export type {LogsDomain} from './logs.js'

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
  readonly list: () => Effect.Effect<BrowserTabList>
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
  /**
   * The plugin's bundler side, from `defineBundlerHook`. Its `transform`, `resolveId` and `load` run in Node, inside
   * the bundler; the function it hands to `ctx.inject` runs in the host page's own module graph, before the app's code
   * and before React, for page-wide hooks that must exist before the host page's own code reads them. The build lifts
   * that function out of this file and deletes it here, so the engine bundle carries none of it, and the runtime never
   * calls the value. `enforce` orders the injected functions as Vite orders plugins: every `pre`, then those without,
   * then every `post`.
   *
   * @example
   * ```ts
   * export default Plugin.define({
   *   id: "viewport",
   *   hooks: defineBundlerHook((ctx) => ctx.inject(() => void install())),
   *   effect: (ctx) => Effect.void,
   * })
   * ```
   */
  readonly hooks?: BundlerHook
  readonly enforce?: 'pre' | 'post'
  readonly effect: (context: Context) => Effect.Effect<void, E, R>
}

export function define<R = Scope.Scope, E extends Error = never>(plugin: Plugin<R, E>) {
  return plugin
}
