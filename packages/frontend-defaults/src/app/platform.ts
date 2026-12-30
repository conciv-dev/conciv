import type {GrabProvider} from '@conciv/grab'
import {type Accessor, untrack} from 'solid-js'
import type {PanelProxy} from '@conciv/protocol/widget'
import type {RouterHistory} from '@tanstack/solid-router'
import type {ComposedPlugin} from '../runtime/plugin/root.js'
import {createSimpleContext} from '@conciv/frontend-plugin-api'
import type {DraftStore} from '../runtime/persistence/drafts.js'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import type {BuiltinPlugins} from '../runtime/plugin/builtins.js'
import type {ConcivSettingsInit, ConcivSurface} from '@conciv/types/config-types'
import {DOCK_REVEAL_EVENT, type WidgetDockRevealDetail} from '@conciv/types/event-bus'
import type {BrowserEngineConnection, EngineConnectionTimings, PageSource} from '@conciv/client'

export function hostEvents(host: Platform['host']): EventTarget {
  return host.kind === 'element' ? host.el : window
}

export function revealDock(platform: Platform): boolean {
  return !hostEvents(platform.host).dispatchEvent(
    new CustomEvent(DOCK_REVEAL_EVENT, {
      detail: {widget: platform.id} satisfies WidgetDockRevealDetail,
      bubbles: true,
      composed: true,
      cancelable: true,
    }),
  )
}

export type ConcivTimings = {
  engine?: Partial<EngineConnectionTimings>
  queryRetryDelayMs?: number
  picker?: {searchWaitMs?: number; previewWaitMs?: number}
  logBatchMs?: number
}

export type HostPage = Accessor<{
  readonly url: string
  readonly title: string
  readonly focused: boolean
  readonly visible: boolean
}>

export type ConnectedEngine = {readonly apiBase: string; readonly connection: BrowserEngineConnection}

export type EngineSource =
  | {readonly kind: 'address'; readonly apiBase: string | undefined; readonly tokenSource?: () => Promise<string>}
  | {readonly kind: 'given'; readonly connect: (page: PageSource) => ConnectedEngine}

export type Platform = {
  engine: EngineSource
  id: WidgetId
  tab: 'claim' | 'fresh'
  navigation: 'browser' | 'stored' | {history: RouterHistory}
  host: {readonly page?: HostPage} & (
    | {readonly kind: 'element'; readonly el: HTMLElement; readonly surface: ConcivSurface}
    | {readonly kind: 'shadow'; readonly root: ShadowRoot}
    | {readonly kind: 'document'}
  )
  settings?: ConcivSettingsInit
  plugins?: readonly ComposedPlugin[]
  builtins?: BuiltinPlugins
  grabProvider?: GrabProvider
  loginCode?: string
  logRedact?: boolean
  panel: PanelProxy
  timings?: ConcivTimings
  drafts?: 'browser' | {readonly kind: 'given'; readonly store: DraftStore}
}

export const {use: usePlatform, provider: PlatformProvider} = createSimpleContext({
  name: 'Platform',
  init: (props: {value: Platform}) => untrack(() => props.value),
})
