import {initLogger, log} from 'evlog'
import type {EngineBinding, EngineConnectionTimings} from '@conciv/client'
import type {RouterHistory} from '@tanstack/solid-router'
import type {GrabProvider} from '@conciv/grab'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import type {ConcivSettingsInit, LogLevel} from '@conciv/types/config-types'
import type {EventBusClient, PanelCommandEventMap} from '@conciv/types/event-bus'

export type {ConcivSettingsInit} from '@conciv/types/config-types'

export type PluginEntry = readonly [plugin: Entry, options: PluginOptions]

type ConcivInitShared = {
  plugins?: readonly PluginEntry[]
  history?: RouterHistory
  settings?: ConcivSettingsInit
  grabProvider?: GrabProvider
  logLevel?: LogLevel
}

type ConcivInitEngineUrl = ConcivInitShared & {
  engine?: never
  apiBase?: string
  engineToken?: () => Promise<string>
  timings?: {
    engine?: Partial<EngineConnectionTimings>
    queryRetryDelayMs?: number
  }
}

type ConcivInitBoundEngine = ConcivInitShared & {
  engine: EngineBinding
  apiBase?: never
  engineToken?: never
  timings?: {
    engine?: never
    queryRetryDelayMs?: number
  }
}

export type ConcivInit = ConcivInitEngineUrl | ConcivInitBoundEngine

export type ConcivHandle = {
  mount: (el: HTMLElement) => Promise<void>
  unmount: () => void
  open: () => void
  close: () => void
  toggle: () => void
  rebind: (apiBase: string) => Promise<void>
}

type MountState = 'unmounted' | 'mounting' | 'mounted'

type PanelCommandName = keyof PanelCommandEventMap & string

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
  let panelCommandsPromise: Promise<EventBusClient<PanelCommandEventMap>> | null = null

  function panelCommands(): Promise<EventBusClient<PanelCommandEventMap>> {
    if (panelCommandsPromise) return panelCommandsPromise
    panelCommandsPromise = import('@conciv/types/event-bus').then((eventBus) =>
      eventBus.createEventBusClient<PanelCommandEventMap>({
        pluginId: eventBus.PANEL_PLUGIN_ID,
        target: () => window,
        reconnectEveryMs: 500,
        maxRetries: 60,
      }),
    )
    return panelCommandsPromise
  }

  async function mount(el: HTMLElement): Promise<void> {
    if (typeof document === 'undefined') return
    if (state !== 'unmounted') return
    state = 'mounting'
    const controller = new AbortController()
    abort = controller
    try {
      const {mountImpl} = await import('./mount-impl.js')
      if (controller.signal.aborted) return
      const impl = mountImpl(init, el)
      teardown = impl.teardown
      rebindImpl = impl.rebind
      state = 'mounted'
      await impl.ready
    } catch (error) {
      if (controller.signal.aborted) return
      teardown?.()
      teardown = undefined
      rebindImpl = undefined
      state = 'unmounted'
      throw error
    }
  }

  function unmount(): void {
    if (state === 'unmounted') return
    abort?.abort()
    teardown?.()
    teardown = undefined
    rebindImpl = undefined
    state = 'unmounted'
    if (panelCommandsPromise) {
      void panelCommandsPromise.then((client) => client.dispose()).catch(() => {})
      panelCommandsPromise = null
    }
  }

  function emitPanelCommand(name: PanelCommandName): void {
    if (typeof window === 'undefined') return
    void panelCommands()
      .then((client) => client.emit(name, undefined))
      .catch((error: unknown) => {
        panelCommandsPromise = null
        log.error({action: 'widget', message: 'panel command failed', command: name, error})
      })
  }

  function open(): void {
    emitPanelCommand('open')
  }

  function close(): void {
    emitPanelCommand('close')
  }

  function toggle(): void {
    emitPanelCommand('toggle')
  }

  async function rebind(apiBase: string): Promise<void> {
    if (state !== 'mounted') return
    await rebindImpl?.(apiBase)
  }

  return {mount, unmount, open, close, toggle, rebind}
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
