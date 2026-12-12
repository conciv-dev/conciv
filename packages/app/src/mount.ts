import {causeFrom, widgetErrors} from '@conciv/errors'
import type {GrabProvider} from '@conciv/grab'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import type {
  EngineDefinition as EngineDefinitionApi,
  PanelDefinition as PanelDefinitionApi,
  WidgetApi,
  WidgetRpc,
} from '@conciv/protocol/widget'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import {WidgetId} from '@conciv/protocol/schema/browser-tab'
import type {WidgetOptions} from './widget.js'

export type {ConcivSettingsInit} from '@conciv/types/config-types'
export type {WidgetRpc} from '@conciv/protocol/widget'

export const PanelDefinition = 'panel' satisfies keyof WidgetApi
export type PanelDefinition = PanelDefinitionApi

export const EngineDefinition = 'engine' satisfies keyof WidgetApi
export type EngineDefinition = EngineDefinitionApi

export type PluginEntry = readonly [plugin: Entry, options: PluginOptions]

export type ConcivInit = {
  id?: string
  plugins?: readonly PluginEntry[]
  settings?: ConcivSettingsInit
  apiBase?: string
  grabProvider?: GrabProvider
  engineToken?: () => Promise<string>
  loginCode?: string
}

export type ConcivHandle = {
  mount: (el: HTMLElement) => Promise<void>
  unmount: () => void
  rpc: WidgetRpc
}

declare global {
  interface Window {
    __CONCIV_API_BASE__?: string
  }
}

type Mounted = {
  readonly parts: Promise<WidgetApi>
  readonly gone: Promise<never>
  readonly unmount: () => void
}

function metaContent(name: string): string {
  return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? ''
}

function queryCore(): string {
  const raw = new URLSearchParams(window.location.search).get('core')
  if (!raw) return ''
  try {
    const url = new URL(raw, window.location.origin)
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]'
    if (loopback || url.origin === window.location.origin) return raw
  } catch {}
  reportError(new Error('ignoring non-loopback cross-origin ?core= api base'))
  return ''
}

function initialApiBase(init: ConcivInit): string | undefined {
  const apiBase = init.apiBase ?? window.__CONCIV_API_BASE__ ?? (metaContent('conciv-api-base') || queryCore())
  if (!apiBase && (init.plugins ?? []).length > 0) return undefined
  return apiBase
}

function isSettingsInit(value: unknown): value is ConcivSettingsInit {
  return typeof value === 'object' && value !== null
}

function metaSettings(): ConcivSettingsInit {
  try {
    const parsed: unknown = JSON.parse(metaContent('conciv-widget') || '{}')
    return isSettingsInit(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function widgetOptions(
  init: ConcivInit,
  id: WidgetId | undefined,
  {builtins, openBrowserDraftStore}: typeof import('./widget.js'),
): WidgetOptions {
  return {
    engine: {kind: 'browser', apiBase: initialApiBase(init), tokenSource: init.engineToken},
    navigation: {widget: id, tab: id === undefined ? undefined : 'claim'},
    settings: init.settings ?? metaSettings(),
    plugins: init.plugins,
    builtins,
    grabProvider: init.grabProvider,
    loginCode: init.loginCode,
    draftStore: openBrowserDraftStore,
  }
}

export function createConciv(init: ConcivInit = {}): ConcivHandle {
  const state: {mounted?: Mounted} = {}

  async function mount(el: HTMLElement): Promise<void> {
    if (typeof document === 'undefined') return
    const id = WidgetId.optional().safeParse(init.id)
    if (!id.success) throw widgetErrors.INVALID_ID()
    if (state.mounted !== undefined) return
    const gone = Promise.withResolvers<never>()
    const parts = Promise.withResolvers<WidgetApi>()
    const partsUntilGone = Promise.race([parts.promise, gone.promise])
    for (const settled of [gone.promise, partsUntilGone]) settled.catch(() => undefined)
    const held: {unmount?: () => void; gone: boolean} = {gone: false}
    const mounted: Mounted = {
      parts: partsUntilGone,
      gone: gone.promise,
      unmount: () => {
        held.gone = true
        gone.reject(widgetErrors.UNMOUNTED())
        held.unmount?.()
      },
    }
    state.mounted = mounted
    try {
      const widgetModule = await import('./widget.js')
      if (held.gone) return
      const widget = widgetModule.mountWidget({page: el}, widgetOptions(init, id.data, widgetModule))
      held.unmount = widget.unmount
      parts.resolve(widget.parts)
      await partsUntilGone.catch(() => undefined)
    } catch (cause) {
      if (state.mounted === mounted) state.mounted = undefined
      mounted.unmount()
      throw widgetErrors.MOUNT_FAILED(causeFrom(cause))
    }
  }

  function call(run: (widget: WidgetApi) => Promise<void>): Promise<void> {
    const mounted = state.mounted
    if (mounted === undefined) return Promise.reject(widgetErrors.NOT_MOUNTED())
    return mounted.parts.then((widget) => Promise.race([run(widget), mounted.gone]))
  }

  const clients: WidgetApi = {
    panel: {
      open: () => call((widget) => widget.panel.open()),
      close: () => call((widget) => widget.panel.close()),
      toggle: () => call((widget) => widget.panel.toggle()),
    },
    engine: {
      rebind: (input) => call((widget) => widget.engine.rebind(input)),
    },
  }

  return {
    mount,
    unmount: () => {
      const mounted = state.mounted
      state.mounted = undefined
      mounted?.unmount()
    },
    rpc: (ref) => clients[ref],
  }
}

function insideCaptureFrame(): boolean {
  try {
    return window.frameElement?.hasAttribute('data-conciv-capture') === true
  } catch {
    return false
  }
}

export async function mountConciv(
  init: Pick<ConcivInit, 'plugins' | 'loginCode'> = {},
): Promise<ConcivHandle | undefined> {
  if (typeof document === 'undefined') return undefined
  if (insideCaptureFrame()) return undefined
  if (document.querySelector('[data-conciv-script-root]')) return undefined
  const el = document.createElement('div')
  el.setAttribute('data-conciv-script-root', '')
  document.body.appendChild(el)
  const handle = createConciv({...init, id: 'conciv'})
  await handle.mount(el).catch((error: unknown) => {
    el.remove()
    throw error
  })
  return handle
}
