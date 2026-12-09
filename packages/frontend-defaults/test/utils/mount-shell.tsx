import {render} from '@solidjs/testing-library'
import {createStore} from 'solid-js/store'
import {onTestFinished} from 'vitest'
import {Deferred, Effect} from 'effect'
import type {PlainLog} from '@internal/log'
import {consoleWrite, startWidgetLog, type WidgetLog} from '@internal/log/client'
import type {WidgetApi} from '@conciv/protocol/widget'
import type {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {createMemoryHistory, type RouterHistory} from '@tanstack/solid-router'
import {createFakeEngine, type FakeEngine} from '@internal/test-utils'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import type {EngineConnectionTimings} from '@conciv/client'
import type {Plugin, PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import {
  ConcivApp,
  createBrowserEngine,
  createDraftStore,
  WIDGET_LAYER,
  type DraftStore,
  type Platform,
  type PlatformEngine,
} from '../../src/frontend-defaults.js'

const TIMINGS: NonNullable<Platform['timings']> = {
  engine: {offlineGraceMs: 10},
  queryRetryDelayMs: 10,
  picker: {searchWaitMs: 0, previewWaitMs: 0},
}

export function shellLog(): WidgetLog {
  const unmounted = new AbortController()
  onTestFinished(() => unmounted.abort())
  return startWidgetLog(unmounted.signal, {
    fallback: consoleWrite({level: 'error', service: 'conciv-test'}),
    batchIntervalMs: 1,
  })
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

export function memoryDrafts(log: PlainLog): DraftStore {
  const documents = new Map<string, string>()
  const blobs = new Map<string, Blob>()
  return createDraftStore(
    {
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
    },
    {log},
  )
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
  readonly log?: WidgetLog
}

function noEngineAt(apiBase: string): never {
  throw new Error(`no fake engine answers at ${apiBase}`)
}

function shellBinding(options: MountShellOptions, log: WidgetLog) {
  if ('address' in options.engine) {
    const {address, timings} = options.engine
    const browser = createBrowserEngine({
      apiBase: address.apiBase,
      tokenSource: () => Promise.resolve(address.token),
      timings: {...TIMINGS.engine, ...timings},
      logLayer: log.layer,
    })
    onTestFinished(browser.dispose)
    return {engine: browser.engine, connect: browser.connect}
  }
  const bound = options.engine
  const current: {engine: PlatformEngine} = {
    engine: {kind: 'bound', apiBase: bound.apiBase, connection: bound.connection},
  }
  const [changes, setChanges] = createStore({count: 0})
  const connect = (apiBase: string, token: string | undefined): void => {
    const engine = options.rebinds?.find((candidate) => candidate.apiBase === apiBase) ?? noEngineAt(apiBase)
    const tokenSource = token === undefined ? options.engineToken : undefined
    current.engine = {kind: 'bound', apiBase, connection: engine.connect({token, tokenSource})}
    setChanges('count', (count) => count + 1)
  }
  const engine = (): PlatformEngine => {
    void changes.count
    return current.engine
  }
  return {engine, connect}
}

function shellNavigation(options: MountShellOptions): Platform['navigation'] {
  const navigation = options.navigation
  if (navigation === undefined)
    return {
      history:
        options.history ?? createMemoryHistory({initialEntries: [...(options.initialEntries ?? ['/panel?open=true'])]}),
    }
  return {widget: navigation.widget, persist: navigation.persist ?? true}
}

function shellEntry(plugin: ShellPlugin): Entry {
  const {setup, ...declarations} = plugin.plugin
  return {...declarations, id: plugin.id, windowEntry: setup && (async () => ({default: setup}))}
}

export async function mountShell(options: MountShellOptions): Promise<WidgetApi> {
  forgetPlace()
  const widget = Deferred.makeUnsafe<WidgetApi>()
  const plugins = options.plugins ?? []
  const builtins = plugins.filter((plugin) => plugin.builtin === true)
  const log = options.log ?? shellLog()
  const binding = shellBinding(options, log)
  const platform: Platform = {
    engine: binding.engine,
    connect: binding.connect,
    navigation: shellNavigation(options),
    browserTab: options.browserTab,
    root: document,
    settings: options.settings,
    plugins: plugins
      .filter((plugin) => plugin.builtin !== true)
      .map((plugin) => [shellEntry(plugin), plugin.options ?? {}] as const),
    builtins: {
      entries: builtins.map(shellEntry),
      serverBuiltins: builtins.flatMap((plugin) => (plugin.server === true ? [plugin.id] : [])),
    },
    timings: TIMINGS,
    draftStore: (input) => options.drafts ?? memoryDrafts(input.log),
    loginCode: options.loginCode,
    log,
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
