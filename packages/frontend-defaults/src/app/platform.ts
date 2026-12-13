import {untrack} from 'solid-js'
import type {RouterHistory} from '@tanstack/solid-router'
import type {Deferred} from 'effect'
import type {EngineConnection, EngineConnectionTimings} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {WidgetApi} from '@conciv/protocol/widget'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import type {ComposedPlugin} from '../runtime/plugin/root.js'
import type {BuiltinPlugins} from '../runtime/plugin/builtins.js'
import type {DraftStore} from '../runtime/persistence/drafts.js'
import {createSimpleContext} from './simple-context.js'

export type ConcivTimings = {
  engine?: Partial<EngineConnectionTimings>
  queryRetryDelayMs?: number
  picker?: {searchWaitMs?: number; previewWaitMs?: number}
  logBatchMs?: number
}

export type EngineBinding = {readonly apiBase: string; readonly connection: EngineConnection}

export type PlatformEngine = ({readonly kind: 'bound'} & EngineBinding) | {readonly kind: 'servers'}

export type EngineSource =
  | {readonly kind: 'address'; readonly apiBase: string | undefined; readonly tokenSource?: () => Promise<string>}
  | {readonly kind: 'bound'; readonly binding: EngineBinding}

export type Platform = {
  engine: EngineSource
  id: WidgetId
  tab: 'claim' | 'fresh'
  navigation: 'browser' | 'stored' | {history: RouterHistory}
  root: ShadowRoot | Document
  settings?: ConcivSettingsInit
  plugins?: readonly ComposedPlugin[]
  builtins?: BuiltinPlugins
  grabProvider?: GrabProvider
  loginCode?: string
  logRedact?: boolean
  widget: Deferred.Deferred<WidgetApi>
  timings?: ConcivTimings
  draftStore?: (writable: () => boolean) => DraftStore | undefined
}

export const {use: usePlatform, provider: PlatformProvider} = createSimpleContext({
  name: 'Platform',
  init: (props: {value: Platform}) => untrack(() => props.value),
})
