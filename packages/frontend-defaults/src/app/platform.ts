import type {Accessor} from 'solid-js'
import type {RouterHistory} from '@tanstack/solid-router'
import type {Deferred} from 'effect'
import type {EngineConnection, EngineConnectionTimings} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {WidgetApi} from '@conciv/protocol/widget'
import type {BrowserTabId, WidgetId} from '@conciv/protocol/schema/browser-tab'
import type {PlainLog} from '@internal/log'
import type {WidgetLog} from '@internal/log/client'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import type {ComposedPlugin} from '../runtime/plugin/root.js'
import type {BuiltinPlugins} from '../runtime/plugin/builtins.js'
import type {DraftStore} from '../runtime/persistence/drafts.js'

export type ConcivTimings = {
  engine?: Partial<EngineConnectionTimings>
  queryRetryDelayMs?: number
  picker?: {searchWaitMs?: number; previewWaitMs?: number}
}

export type EngineBinding = {readonly apiBase: string; readonly connection: EngineConnection}

export type PlatformEngine = ({readonly kind: 'bound'} & EngineBinding) | {readonly kind: 'servers'}

export type Platform = {
  engine: Accessor<PlatformEngine>
  connect?: (apiBase: string, token: string | undefined) => void
  navigation: 'browser' | {widget: WidgetId | undefined; persist: boolean} | {history: RouterHistory}
  browserTab?: BrowserTabId
  root: ShadowRoot | Document
  settings?: ConcivSettingsInit
  plugins?: readonly ComposedPlugin[]
  builtins?: BuiltinPlugins
  grabProvider?: GrabProvider
  loginCode?: string
  log: WidgetLog
  widget: Deferred.Deferred<WidgetApi>
  timings?: ConcivTimings
  draftStore?: (input: {readonly writable: () => boolean; readonly log: PlainLog}) => DraftStore | undefined
}
