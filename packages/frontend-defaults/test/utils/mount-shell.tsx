import {render} from '@solidjs/testing-library'
import {onTestFinished} from 'vitest'
import {Deferred, Effect} from 'effect'
import type {WidgetApi} from '@conciv/protocol/widget'
import type {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {createMemoryHistory, type RouterHistory} from '@tanstack/solid-router'
import {createFakeEngine, type FakeEngine} from '@internal/test-utils'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import type {EngineConnectionTimings} from '@conciv/client'
import type {Plugin, PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import {ConcivApp, createDraftStore, WIDGET_LAYER, type DraftStore, type Platform} from '../../src/frontend-defaults.js'

const TIMINGS: NonNullable<Platform['timings']> = {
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
  readonly id?: string | null
  readonly browserTab?: BrowserTabId
  readonly drafts?: DraftStore | 'browser'
  readonly loginCode?: string
}

function shellEngineSource(options: MountShellOptions): Pick<Platform, 'engine' | 'timings'> {
  if ('address' in options.engine) {
    const {address, timings} = options.engine
    return {
      engine: {kind: 'address', apiBase: address.apiBase, tokenSource: () => Promise.resolve(address.token)},
      timings: {...TIMINGS, engine: {...TIMINGS.engine, ...timings}},
    }
  }
  return {
    engine: {kind: 'given', engine: {apiBase: options.engine.apiBase, connection: options.engine.connection}},
    timings: {...TIMINGS, engine: {...TIMINGS.engine, callDeadlineMs: 300}},
  }
}

function shellNavigation(options: MountShellOptions): Platform['navigation'] {
  if (options.id !== undefined) return 'stored'
  return {
    history:
      options.history ?? createMemoryHistory({initialEntries: [...(options.initialEntries ?? ['/panel?open=true'])]}),
  }
}

function shellDrafts(drafts: MountShellOptions['drafts']): Platform['drafts'] {
  if (drafts !== 'browser') return {kind: 'given', store: drafts ?? memoryDrafts()}
  onTestFinished(() => {
    indexedDB.deleteDatabase('conciv-drafts')
  })
  return 'browser'
}

function shellEntry(plugin: ShellPlugin): Entry {
  const {setup, ...declarations} = plugin.plugin
  return {...declarations, id: plugin.id, windowEntry: setup && (async () => ({default: setup}))}
}

function seedBrowserTab(options: MountShellOptions): void {
  if (typeof options.id !== 'string' || options.browserTab === undefined) return
  const key = `conciv-tab-id:${options.id}`
  onTestFinished(() => sessionStorage.removeItem(key))
  sessionStorage.setItem(key, options.browserTab)
}

export async function mountShell(options: MountShellOptions): Promise<WidgetApi> {
  forgetPlace()
  seedBrowserTab(options)
  const widget = Deferred.makeUnsafe<WidgetApi>()
  const plugins = options.plugins ?? []
  const builtins = plugins.filter((plugin) => plugin.builtin === true)
  const platform: Platform = {
    ...shellEngineSource(options),
    id: options.id ?? 'conciv',
    tab: typeof options.id === 'string' ? 'claim' : 'fresh',
    navigation: shellNavigation(options),
    root: document,
    settings: options.settings,
    plugins: plugins
      .filter((plugin) => plugin.builtin !== true)
      .map((plugin) => [shellEntry(plugin), plugin.options ?? {}] as const),
    builtins: {
      entries: builtins.map(shellEntry),
      serverBuiltins: builtins.flatMap((plugin) => (plugin.server === true ? [plugin.id] : [])),
    },
    drafts: shellDrafts(options.drafts),
    loginCode: options.loginCode,
    widget,
  }
  const container = document.createElement('div')
  container.setAttribute('data-conciv-root', '')
  container.style.position = 'fixed'
  container.style.inset = '0'
  container.style.pointerEvents = 'none'
  container.style.zIndex = String(WIDGET_LAYER)
  document.body.append(container)
  onTestFinished(() => container.remove())
  render(() => <ConcivApp platform={platform} />, {container})
  return Effect.runPromise(Deferred.await(widget))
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
