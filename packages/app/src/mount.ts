import {widgetErrors} from '@conciv/errors'
import type {EngineConnectionTimings} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import type {Engine} from '@conciv/protocol/widget'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import {WidgetId} from '@conciv/protocol/schema/browser-tab'
import {mountImpl} from './mount-impl.js'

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

export type ConcivHandle = {
  unmount: () => void
}

export function createConciv(el: HTMLElement, init: ConcivInit = {}): ConcivHandle {
  if (!WidgetId.optional().safeParse(init.id).success) throw widgetErrors.INVALID_ID()
  let dispose: (() => void) | undefined = mountImpl(init, el)
  return {
    unmount: () => {
      const disposing = dispose
      dispose = undefined
      disposing?.()
    },
  }
}

function insideCaptureFrame(): boolean {
  try {
    return window.frameElement?.hasAttribute('data-conciv-capture') === true
  } catch {
    return false
  }
}

export function mountConciv(init: Pick<ConcivInit, 'plugins' | 'logRedact' | 'loginCode'> = {}): void {
  if (typeof document === 'undefined') return
  if (insideCaptureFrame()) return
  if (document.querySelector('[data-conciv-script-root]')) return
  const el = document.createElement('div')
  el.setAttribute('data-conciv-script-root', '')
  document.body.appendChild(el)
  try {
    createConciv(el, {...init, id: 'conciv'})
  } catch (error) {
    el.remove()
    throw error
  }
}
