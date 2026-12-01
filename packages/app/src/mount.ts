import {initLogger} from 'evlog'
import {widgetErrors} from '@conciv/errors'
import type {EngineConnectionTimings} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import type {ConcivSettingsInit, LogLevel} from '@conciv/types/config-types'
import type {mountImpl} from './mount-impl.js'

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

export type WidgetApiRef<TApi> = {
  readonly $$type: '@conciv/WidgetApiRef'
  readonly id: string
  readonly methods: ReadonlyArray<keyof TApi & string>
  readonly T: TApi
}

function defineWidgetApiRef<TApi>(id: string, methods: ReadonlyArray<keyof TApi & string>): WidgetApiRef<TApi> {
  return {$$type: '@conciv/WidgetApiRef', id, methods, T: undefined as never}
}

export const Panel: WidgetApiRef<{open(): Promise<void>; close(): Promise<void>; toggle(): Promise<void>}> =
  defineWidgetApiRef('panel', ['open', 'close', 'toggle'])

export const Engine: WidgetApiRef<{rebind(apiBase: string): Promise<void>}> = defineWidgetApiRef('engine', ['rebind'])

export type ConcivHandle = {
  instance: () => string | undefined
  mount: (el: HTMLElement) => Promise<void>
  unmount: () => void
  rpc: <TApi>(ref: WidgetApiRef<TApi>) => TApi
}

type MountState = 'unmounted' | 'mounting' | 'mounted'

type MountedImpl = ReturnType<typeof mountImpl>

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
  let instance: string | undefined
  let impl: PromiseWithResolvers<MountedImpl | undefined> | undefined

  function forgetMount(): void {
    impl?.resolve(undefined)
    teardown = undefined
    instance = undefined
    state = 'unmounted'
    impl = undefined
  }

  async function mount(el: HTMLElement): Promise<void> {
    if (typeof document === 'undefined') return
    if (state !== 'unmounted') return
    state = 'mounting'
    const controller = new AbortController()
    abort = controller
    const mounted = crypto.randomUUID()
    const loading = Promise.withResolvers<MountedImpl | undefined>()
    instance = mounted
    impl = loading
    try {
      const {mountImpl} = await import('./mount-impl.js')
      if (controller.signal.aborted) return
      const created = mountImpl(init, el, mounted)
      teardown = created.teardown
      state = 'mounted'
      loading.resolve(created)
      await created.ready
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

  async function call(id: string, method: string, args: readonly unknown[]): Promise<unknown> {
    const loading = impl
    if (loading === undefined) throw widgetErrors.NOT_MOUNTED()
    const loaded = await loading.promise
    if (loaded === undefined) throw widgetErrors.UNMOUNTED()
    return loaded.call(id, method, args)
  }

  function rpc<TApi>(ref: WidgetApiRef<TApi>): TApi {
    return Object.fromEntries(
      ref.methods.map((method) => [method, (...args: unknown[]) => call(ref.id, method, args)]),
    ) as TApi
  }

  return {instance: () => instance, mount, unmount, rpc}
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
