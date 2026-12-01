import {initLogger, log} from 'evlog'
import type {EngineConnectionTimings} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import type {ConcivSettingsInit, LogLevel} from '@conciv/types/config-types'

export type {ConcivSettingsInit} from '@conciv/types/config-types'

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
  instance: () => string | undefined
  mount: (el: HTMLElement) => Promise<void>
  unmount: () => void
  open: () => void
  close: () => void
  toggle: () => void
  rebind: (apiBase: string) => Promise<void>
}

type MountState = 'unmounted' | 'mounting' | 'mounted'

type PanelCommandName = 'open' | 'close' | 'toggle'

type WidgetCommands = Record<PanelCommandName, () => void>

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
  let rebindImpl: ((apiBase: string) => Promise<void>) | undefined
  let instance: string | undefined
  let widget: Promise<WidgetCommands> | undefined

  function forgetMount(): void {
    teardown = undefined
    rebindImpl = undefined
    instance = undefined
    state = 'unmounted'
    widget = undefined
  }

  async function mount(el: HTMLElement): Promise<void> {
    if (typeof document === 'undefined') return
    if (state !== 'unmounted') return
    state = 'mounting'
    const controller = new AbortController()
    abort = controller
    const mounted = crypto.randomUUID()
    const interactive = Promise.withResolvers<WidgetCommands>()
    instance = mounted
    widget = interactive.promise
    try {
      const {mountImpl} = await import('./mount-impl.js')
      if (controller.signal.aborted) return
      const impl = mountImpl(init, el, mounted)
      teardown = impl.teardown
      rebindImpl = impl.rebind
      state = 'mounted'
      await impl.ready
      if (!controller.signal.aborted) interactive.resolve(impl)
    } catch (error) {
      if (controller.signal.aborted) return
      teardown?.()
      forgetMount()
      throw error
    }
  }

  function unmount(): void {
    if (state === 'unmounted') return
    abort?.abort()
    teardown?.()
    forgetMount()
  }

  function callWidgetCommand(name: PanelCommandName): void {
    void widget
      ?.then((current) => current[name]())
      .catch((error: unknown) => {
        log.error({action: 'widget', message: 'panel command failed', command: name, error})
      })
  }

  function open(): void {
    callWidgetCommand('open')
  }

  function close(): void {
    callWidgetCommand('close')
  }

  function toggle(): void {
    callWidgetCommand('toggle')
  }

  async function rebind(apiBase: string): Promise<void> {
    if (state !== 'mounted') return
    await rebindImpl?.(apiBase)
  }

  return {instance: () => instance, mount, unmount, open, close, toggle, rebind}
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
