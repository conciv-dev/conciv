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

export type Enforce = 'pre' | 'post'

export interface Plugin {
  readonly id: string
  /**
   * @remarks Where this plugin's `prelude` goes among the others: every `pre`, then those without, then every
   * `post`, ties broken by the order the app's config lists the plugins in.
   */
  readonly enforce?: Enforce
  /**
   * Produces the code that must run before the host framework. It runs in Node, in the bundler, at config time, and
   * returns text; it is not the page code and is never turned into it. conciv concatenates what every plugin returns
   * into the first script the page runs, before the widget is imported.
   *
   * The text has to stand on its own: an `import` statement fails the build, and `import()` takes a relative path, an
   * absolute path or a url, never a bare package name. On Vite that is the page's own limit, since the served script is
   * a classic one; on webpack, rspack and Next the text lands in a module that could resolve more, and conciv holds it
   * to the same rule so that one producer's text runs on every bundler. Keep it small — it is synchronous work before
   * first paint — and reach anything larger with `import()` once it has installed what had to come first.
   *
   * @example
   * ```ts
   * export default Plugin.define({id: 'hook', enforce: 'pre', prelude: () => readFileSync(hookFile, 'utf8')})
   * ```
   */
  readonly prelude?: () => string
  readonly setup?: (context: Context) => Promise<Cleanup | void> | Cleanup | void
}

export function define(plugin: Plugin): Plugin {
  return plugin
}
