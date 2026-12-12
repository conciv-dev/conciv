import type {EngineConnectionTimings} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import type {Engine} from '@conciv/protocol/widget'
import type {ConcivSettingsInit} from '@conciv/types/config-types'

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

export function mountConciv(el: HTMLElement, init: ConcivInit = {}): {unmount: () => void} {
  if (typeof document === 'undefined') return {unmount: () => {}}
  const mounting = new AbortController()
  let dispose = () => {}
  import('./mount-impl.js')
    .then(({mountImpl}) => {
      if (!mounting.signal.aborted) dispose = mountImpl(el, init)
    })
    .catch(reportError)
  return {
    unmount: () => {
      mounting.abort()
      dispose()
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

export function startConciv(init: Pick<ConcivInit, 'plugins' | 'logRedact' | 'loginCode'> = {}): void {
  if (typeof document === 'undefined') return
  if (insideCaptureFrame()) return
  if (document.querySelector('[data-conciv-script-root]')) return
  const el = document.createElement('div')
  el.setAttribute('data-conciv-script-root', '')
  document.body.appendChild(el)
  mountConciv(el, {...init, id: 'conciv'})
}
