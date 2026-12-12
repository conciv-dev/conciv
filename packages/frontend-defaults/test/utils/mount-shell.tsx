import {onCleanup} from 'solid-js'
import {render} from '@solidjs/testing-library'
import {onTestFinished} from 'vitest'
import type {WidgetApi} from '@conciv/protocol/widget'
import type {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {createMemoryHistory, type RouterHistory} from '@tanstack/solid-router'
import {createFakeEngine, type FakeEngine} from '@internal/test-utils'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import type {EngineConnectionTimings} from '@conciv/client'
import type {Plugin, PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import {
  createDraftStore,
  mountWidget,
  WIDGET_LAYER,
  type DraftStore,
  type WidgetEngine,
  type WidgetNavigation,
  type WidgetOptions,
  type WidgetTimings,
} from '../../src/frontend-defaults.js'

const TIMINGS: WidgetTimings = {
  engine: {offlineGraceMs: 10},
  queryRetryDelayMs: 10,
  picker: {searchWaitMs: 0, previewWaitMs: 0},
  logBatchMs: 1,
}

export function shellEngine(engine: FakeEngine = createFakeEngine()): FakeEngine {
  onTestFinished(() => {
    engine.dispose()
    const unanswered = engine.unanswered()
    if (unanswered.length > 0)
      throw new Error(`the fake engine was asked for what no test gave it: ${unanswered.join(', ')}`)
  })
  return engine
}

export function memoryDrafts(): DraftStore {
  const documents = new Map<string, string>()
  const blobs = new Map<string, Blob>()
  return createDraftStore({
    get: async (key) => documents.get(key) ?? null,
    set: async (key, value) => {
      documents.set(key, value)
      return []
    },
    remove: async (key) => {
      documents.delete(key)
    },
    keys: async () => [...documents.keys()],
    clear: async () => {
      documents.clear()
      blobs.clear()
    },
    putBlob: async (blob) => {
      const id = crypto.randomUUID()
      blobs.set(id, blob)
      return id
    },
    getBlob: async (id) => blobs.get(id) ?? null,
  })
}

export type ShellPlugin = {
  readonly id: string
  readonly plugin: Plugin.Definition
  readonly options?: PluginOptions
  readonly builtin?: boolean
  readonly server?: boolean
}

type RealShellEngine = {
  readonly address: {readonly apiBase: string; readonly token: string}
  readonly timings?: Partial<EngineConnectionTimings>
}

type MountShellOptions = {
  readonly engine: Pick<FakeEngine, 'apiBase' | 'connection'> | RealShellEngine
  readonly plugins?: readonly ShellPlugin[]
  readonly initialEntries?: readonly string[]
  readonly settings?: ConcivSettingsInit
  readonly history?: RouterHistory
  readonly navigation?: {readonly widget: string | undefined; readonly persist?: boolean}
  readonly browserTab?: BrowserTabId
  readonly rebinds?: readonly FakeEngine[]
  readonly engineToken?: () => Promise<string>
  readonly drafts?: DraftStore
  readonly loginCode?: string
}

function noEngineAt(apiBase: string): never {
  throw new Error(`no fake engine answers at ${apiBase}`)
}

function widgetEngine(options: MountShellOptions): WidgetEngine {
  if ('address' in options.engine) {
    const {address} = options.engine
    return {kind: 'browser', apiBase: address.apiBase, tokenSource: () => Promise.resolve(address.token)}
  }
  return {
    kind: 'bound',
    apiBase: options.engine.apiBase,
    connection: options.engine.connection,
    rebind: (apiBase, token) => {
      const engine = options.rebinds?.find((candidate) => candidate.apiBase === apiBase) ?? noEngineAt(apiBase)
      return engine.connect({token, tokenSource: token === undefined ? options.engineToken : undefined})
    },
  }
}

function shellTimings(options: MountShellOptions): WidgetTimings {
  if (!('address' in options.engine)) return TIMINGS
  return {...TIMINGS, engine: {...TIMINGS.engine, ...options.engine.timings}}
}

function shellNavigation(options: MountShellOptions): WidgetNavigation {
  const navigation = options.navigation
  if (navigation === undefined)
    return {
      history:
        options.history ?? createMemoryHistory({initialEntries: [...(options.initialEntries ?? ['/panel?open=true'])]}),
    }
  const tab = options.browserTab
  return {widget: navigation.widget, tab: tab === undefined ? undefined : {tab, persist: navigation.persist ?? true}}
}

function shellEntry(plugin: ShellPlugin): Entry {
  const {setup, ...declarations} = plugin.plugin
  return {...declarations, id: plugin.id, windowEntry: setup && (async () => ({default: setup}))}
}

export async function mountShell(options: MountShellOptions): Promise<WidgetApi> {
  forgetPlace()
  const plugins = options.plugins ?? []
  const builtins = plugins.filter((plugin) => plugin.builtin === true)
  const widgetOptions: WidgetOptions = {
    engine: widgetEngine(options),
    navigation: shellNavigation(options),
    settings: options.settings,
    plugins: plugins
      .filter((plugin) => plugin.builtin !== true)
      .map((plugin) => [shellEntry(plugin), plugin.options ?? {}] as const),
    builtins: {
      entries: builtins.map(shellEntry),
      serverBuiltins: builtins.flatMap((plugin) => (plugin.server === true ? [plugin.id] : [])),
    },
    timings: shellTimings(options),
    draftStore: () => options.drafts ?? memoryDrafts(),
    loginCode: options.loginCode,
  }
  return mountInTestContainer(widgetOptions)
}

function mountInTestContainer(options: WidgetOptions): Promise<WidgetApi> {
  const container = document.createElement('div')
  container.setAttribute('data-conciv-root', '')
  container.style.position = 'fixed'
  container.style.inset = '0'
  container.style.pointerEvents = 'none'
  container.style.zIndex = String(WIDGET_LAYER)
  document.body.append(container)
  const parts = Promise.withResolvers<WidgetApi>()
  const {unmount} = render(() => {
    const mounted = mountWidget({document: container}, options)
    onCleanup(() => {
      mounted.unmount()
      container.remove()
    })
    mounted.parts.then(parts.resolve, parts.reject)
    return undefined
  })
  onTestFinished(unmount)
  return parts.promise
}

const QUICK_HEIGHT_KEY = 'conciv-qt-height'

const PLACE_KEYS = ['launcher-spot', 'panel-size', 'sheet-height', 'dock-width', 'dock-height', 'magnetic']

export function forgetPlace(stored: Record<string, unknown> = {}): void {
  onTestFinished(() => {
    for (const key of PLACE_KEYS) localStorage.removeItem(`conciv.global:${key}`)
  })
  for (const [key, value] of Object.entries(stored)) localStorage.setItem(`conciv.global:${key}`, JSON.stringify(value))
}

export function forgetQuickHeight(seeded?: string): void {
  onTestFinished(() => localStorage.removeItem(QUICK_HEIGHT_KEY))
  if (seeded !== undefined) localStorage.setItem(QUICK_HEIGHT_KEY, seeded)
}
