import type {GrabProvider} from '@conciv/grab'
import {PANEL_EVENT} from '@conciv/types/event-bus'
import {causeFrom, widgetErrors} from '@conciv/errors'
import type {EngineConnectionTimings} from '@conciv/client'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import {WidgetId} from '@conciv/protocol/schema/browser-tab'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import {createPanelProxy, type Engine, type PanelProxy, WidgetPanelCommandSchema} from '@conciv/protocol/widget'

export type {ConcivSettingsInit} from '@conciv/types/config-types'
export type {Engine} from '@conciv/protocol/widget'

export type PluginEntry = readonly [plugin: Entry, options: PluginOptions]

export type ConcivInit = {
  id?: string
  plugins?: readonly PluginEntry[]
  settings?: ConcivSettingsInit
  apiBase?: string
  grabProvider?: GrabProvider
  engineToken?: () => Promise<string>
  loginCode?: string
  /** @internal */
  engine?: Engine
  timings?: {
    engine?: Partial<EngineConnectionTimings>
    queryRetryDelayMs?: number
  }
  logRedact?: boolean
}

export type MountedConciv = {readonly unmount: () => void}

function listenForPanel(el: HTMLElement, panel: PanelProxy): () => void {
  const listen = (event: Event) => {
    if (event.target !== el) return
    const command = WidgetPanelCommandSchema.safeParse(event instanceof CustomEvent ? event.detail : undefined)
    if (command.success) panel.run(command.data).catch(reportError)
  }
  el.addEventListener(PANEL_EVENT, listen)
  return () => el.removeEventListener(PANEL_EVENT, listen)
}

function insideCaptureFrame(): boolean {
  try {
    return window.frameElement?.hasAttribute('data-conciv-capture') === true
  } catch {
    return false
  }
}

export function mountConciv(el: HTMLElement, init: ConcivInit = {}): MountedConciv {
  const id = WidgetId.safeParse(init.id ?? `widget_${crypto.randomUUID()}`)
  if (!id.success) throw widgetErrors.INVALID_ID()
  if (insideCaptureFrame()) return {unmount: () => undefined}
  const panel = createPanelProxy()
  const unlisten = listenForPanel(el, panel)
  const mounting = new AbortController()
  let dispose: (() => void) | undefined
  import('./mount-impl.js')
    .then(({mountImpl}) => {
      if (!mounting.signal.aborted) dispose = mountImpl({init, id: id.data, el, panel})
    })
    .catch((cause: unknown) => {
      unlisten()
      reportError(widgetErrors.MOUNT_FAILED(causeFrom(cause)))
    })
  return {
    unmount: () => {
      if (mounting.signal.aborted) return
      mounting.abort()
      unlisten()
      dispose?.()
    },
  }
}
