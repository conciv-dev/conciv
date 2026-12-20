import {createEffect, onCleanup, untrack, type Accessor} from 'solid-js'
import type {RouterHistory} from '@tanstack/solid-router'
import type {BrowserEngineConnection, EngineConnectionTimings, PageSource} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {PanelProxy} from '@conciv/protocol/widget'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import {makeEventListener} from '@solid-primitives/event-listener'
import type {ConcivSettingsInit, ConcivSurface} from '@conciv/types/config-types'
import {
  DOCK_REVEAL_EVENT,
  PANEL_TOGGLED_EVENT,
  type WidgetDockRevealDetail,
  type WidgetPanelToggledDetail,
} from '@conciv/types/event-bus'
import type {ComposedPlugin} from '../runtime/plugin/root.js'
import type {BuiltinPlugins} from '../runtime/plugin/builtins.js'
import type {DraftStore} from '../runtime/persistence/drafts.js'
import type {Boxes} from '../shell/launcher/boxes.js'
import type {LauncherChoice} from '../settings/preferences-schema.js'
import {createSimpleContext} from './simple-context.js'

export function hostEvents(host: Platform['host']): EventTarget {
  return host.kind === 'element' ? host.el : window
}

export function reportPanelToHost(input: {
  host: Platform['host']
  id: string
  open: () => boolean
  connected: () => boolean
  launcherShown: () => boolean
  boxes: () => Boxes
  fab: () => HTMLButtonElement | undefined
  launcher: () => LauncherChoice
}): {revealDock: () => boolean} {
  const events = hostEvents(input.host)
  const mascotRect = (): {x: number; y: number; width: number; height: number} | null => {
    const fab = input.fab()
    if (input.launcher() !== 'mascot' || (fab && getComputedStyle(fab).visibility === 'hidden')) return null
    const rect = fab?.getBoundingClientRect()
    return rect ? {x: rect.x, y: rect.y, width: rect.width, height: rect.height} : null
  }
  const report = () => {
    const open = input.open()
    events.dispatchEvent(
      new CustomEvent(PANEL_TOGGLED_EVENT, {
        detail: {
          widget: input.id,
          open,
          connected: input.connected(),
          mascotRect: open ? null : mascotRect(),
        } satisfies WidgetPanelToggledDetail,
        bubbles: true,
        composed: true,
      }),
    )
  }
  const revealDock = (): boolean =>
    !events.dispatchEvent(
      new CustomEvent(DOCK_REVEAL_EVENT, {
        detail: {widget: input.id} satisfies WidgetDockRevealDetail,
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    )
  createEffect(() => {
    input.open()
    input.connected()
    input.launcherShown()
    input.boxes()
    let lastKey = ''
    let stableFrames = 0
    let frame = 0
    const tick = () => {
      const rect = mascotRect()
      const key = input.open() ? 'open' : rect ? [rect.x, rect.y, rect.width, rect.height].join(':') : 'none'
      if (key === lastKey) {
        stableFrames += 1
      }
      if (key !== lastKey) {
        lastKey = key
        stableFrames = 0
        report()
      }
      if (stableFrames < 6) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    onCleanup(() => cancelAnimationFrame(frame))
  })
  makeEventListener(window, 'resize', report)
  return {revealDock}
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
