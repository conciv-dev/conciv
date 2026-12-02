import {initLogger} from 'evlog'
import {createORPCClient, DynamicLink} from '@orpc/client'
import type {EngineConnectionTimings} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import type {ConcivSettingsInit, LogLevel} from '@conciv/types/config-types'
import {
  widgetCallError,
  type WidgetClient,
  type WidgetContract,
  type WidgetLink,
  type WidgetRef,
  type WidgetRpc,
} from '@conciv/protocol/widget'

export type {ConcivSettingsInit} from '@conciv/types/config-types'
export {Engine, Panel} from '@conciv/protocol/widget'

export type PluginEntry = readonly [plugin: Entry, options: PluginOptions]

export type ConcivInit = {
  plugins?: readonly PluginEntry[]
  settings?: ConcivSettingsInit
  apiBase?: string
  grabProvider?: GrabProvider
  engineToken?: () => Promise<string>
  timings?: {
    engine?: Partial<EngineConnectionTimings>
    queryRetryDelayMs?: number
  }
  logLevel?: LogLevel
}

export type ConcivHandle = {
  mount: (el: HTMLElement) => Promise<void>
  unmount: () => void
  rpc: WidgetRpc
}

type MountState = 'unmounted' | 'mounting' | 'mounted'

function refuse(code: Parameters<typeof widgetCallError>[0]): Promise<WidgetLink> {
  const refused = Promise.reject(widgetCallError(code))
  refused.catch(() => {})
  return refused
}

function startPageLog(level: LogLevel): void {
  initLogger({
    enabled: level !== 'off',
    ...(level === 'off' ? {} : {minLevel: level}),
    env: {service: 'conciv-page'},
    _suppressDrainWarning: true,
  })
}

export function createConciv(init: ConcivInit = {}): ConcivHandle {
  startPageLog(init.logLevel ?? 'off')
  let state: MountState = 'unmounted'
  let abort: AbortController | undefined
  let teardown: (() => void) | undefined
  let widget = refuse('NOT_MOUNTED')
  const client = createORPCClient<WidgetClient>(new DynamicLink(() => widget), {
    interceptors: [(options) => options.next({...options, signal: mountSignal(options.signal)})],
  })

  function mountSignal(signal: AbortSignal | undefined): AbortSignal | undefined {
    const mounted = abort?.signal
    if (mounted === undefined) return signal
    return signal === undefined ? mounted : AbortSignal.any([signal, mounted])
  }

  async function mount(el: HTMLElement): Promise<void> {
    if (typeof document === 'undefined') return
    if (state !== 'unmounted') return
    state = 'mounting'
    const controller = new AbortController()
    abort = controller
    const ready = Promise.withResolvers<WidgetLink>()
    ready.promise.catch(() => {})
    controller.signal.addEventListener(
      'abort',
      () => {
        widget = refuse('UNMOUNTED')
        ready.reject(controller.signal.reason)
      },
      {once: true},
    )
    widget = ready.promise
    try {
      const {mountImpl} = await import('./mount-impl.js')
      if (controller.signal.aborted) return
      const impl = mountImpl(init, el)
      teardown = impl.teardown
      state = 'mounted'
      void impl.ready.then(ready.resolve)
      await ready.promise
    } catch (error) {
      if (controller.signal.aborted) return
      ready.reject(error)
      widget = refuse('NOT_MOUNTED')
      teardown?.()
      teardown = undefined
      state = 'unmounted'
      throw error
    }
  }

  function unmount(): void {
    if (state === 'unmounted') return
    abort?.abort(widgetCallError('UNMOUNTED'))
    teardown?.()
    teardown = undefined
    state = 'unmounted'
  }

  function rpc<Key extends keyof WidgetContract>(ref: WidgetRef<Key>): WidgetClient[Key] {
    return client[ref.key]
  }

  return {mount, unmount, rpc}
}

function insideCaptureFrame(): boolean {
  try {
    return window.frameElement?.hasAttribute('data-conciv-capture') === true
  } catch {
    return false
  }
}

export function mountConciv(plugins: readonly PluginEntry[] = [], logLevel: LogLevel = 'off'): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve()
  if (insideCaptureFrame()) return Promise.resolve()
  if (document.querySelector('[data-conciv-script-root]')) return Promise.resolve()
  const el = document.createElement('div')
  el.setAttribute('data-conciv-script-root', '')
  document.body.appendChild(el)
  return createConciv({plugins, logLevel})
    .mount(el)
    .catch((error: unknown) => {
      el.remove()
      throw error
    })
}
