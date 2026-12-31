import {onTestFinished} from 'vitest'
import {render} from '@solidjs/testing-library'
import {registerFonts} from '../../src/lib/shadow.js'
import {CHAT_FONTS} from '@conciv/ui-kit-chat/theme/fonts'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type {EngineConnectionTimings} from '@conciv/client'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import {createFakeEngine, type FakeEngine} from '@internal/test-utils'
import type {Plugin, PluginOptions} from '@conciv/frontend-plugin-api'
import {createPanelProxy, type PanelProxy} from '@conciv/protocol/widget'
import {createMemoryHistory, type RouterHistory} from '@tanstack/solid-router'
import {ConcivApp, createDraftStore, type DraftStore, type Platform, WIDGET_LAYER} from '../../src/frontend-defaults.js'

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
  readonly address: {readonly apiBase: string; readonly token?: string}
  readonly timings?: Partial<EngineConnectionTimings>
}

type MountShellOptions = {
  readonly engine: Pick<FakeEngine, 'apiBase' | 'connect'> | RealShellEngine
  readonly plugins?: readonly ShellPlugin[]
  readonly initialEntries?: readonly string[]
  readonly settings?: ConcivSettingsInit
  readonly history?: RouterHistory
  readonly id?: string | null
  readonly browserTab?: BrowserTabId
  readonly drafts?: DraftStore | 'browser'
  readonly loginCode?: string
  readonly host?: 'document' | 'element'
  readonly hostScale?: number
}

function shellEngineSource(options: MountShellOptions): Pick<Platform, 'engine' | 'timings'> {
  if ('address' in options.engine) {
    const {address, timings} = options.engine
    const {token} = address
    return {
      engine: {
        kind: 'address',
        apiBase: address.apiBase,
        tokenSource: token === undefined ? undefined : () => Promise.resolve(token),
      },
      timings: {...TIMINGS, engine: {...TIMINGS.engine, ...timings}},
    }
  }
  const given = options.engine
  return {
    engine: {kind: 'given', connect: (page) => ({apiBase: given.apiBase, connection: given.connect({page})})},
    timings: TIMINGS,
  }
}

function shellNavigation(options: MountShellOptions): Platform['navigation'] {
  if (options.id !== undefined && options.history === undefined && options.initialEntries === undefined) return 'stored'
  return {
    history:
      options.history ?? createMemoryHistory({initialEntries: [...(options.initialEntries ?? ['/panel?open=true'])]}),
  }
}

function shellEntry(plugin: ShellPlugin): Entry {
  const {setup, ...declarations} = plugin.plugin
  return {...declarations, id: plugin.id, windowEntry: setup && (async () => ({default: setup}))}
}

function shellContainer(options: MountShellOptions): HTMLElement {
  const container = document.createElement('div')
  if (options.host !== 'element') container.setAttribute('data-conciv-root', '')
  if (typeof options.id === 'string') {
    container.setAttribute('role', 'group')
    container.setAttribute('aria-label', options.id)
  }
  container.style.position = 'fixed'
  container.style.inset = '0'
  container.style.pointerEvents = 'none'
  container.style.zIndex = String(WIDGET_LAYER)
  if (options.hostScale !== undefined) {
    container.style.transformOrigin = 'top left'
    container.style.transform = `scale(${options.hostScale})`
  }
  document.body.append(container)
  return container
}

function seedBrowserTab(options: MountShellOptions): void {
  if (typeof options.id !== 'string') return
  const key = `conciv-tab-id:${options.id}`
  onTestFinished(() => sessionStorage.removeItem(key))
  if (options.browserTab !== undefined) sessionStorage.setItem(key, options.browserTab)
}

export async function mountShell(options: MountShellOptions): Promise<PanelProxy> {
  forgetPlace()
  seedBrowserTab(options)
  const panel = createPanelProxy()
  const plugins = options.plugins ?? []
  const builtins = plugins.filter((plugin) => plugin.builtin === true)
  const container = shellContainer(options)
  const platform: Platform = {
    ...shellEngineSource(options),
    id: options.id ?? 'conciv',
    tab: typeof options.id === 'string' ? 'claim' : 'fresh',
    navigation: shellNavigation(options),
    host: options.host === 'element' ? {kind: 'element', el: container, surface: 'page'} : {kind: 'document'},
    settings: options.settings,
    plugins: plugins
      .filter((plugin) => plugin.builtin !== true)
      .map((plugin) => [shellEntry(plugin), plugin.options ?? {}] as const),
    builtins: {
      entries: builtins.map(shellEntry),
      serverBuiltins: builtins.flatMap((plugin) => (plugin.server === true ? [plugin.id] : [])),
    },
    drafts: options.drafts === 'browser' ? 'browser' : {kind: 'given', store: options.drafts ?? memoryDrafts()},
    loginCode: options.loginCode,
    panel,
  }
  onTestFinished(() => container.remove())
  render(() => <ConcivApp platform={platform} />, {container})
  await panel.ready
  return panel
}

export function readStripGeometry(at: string, element: Element, loadingdone: number): Record<string, unknown> {
  if (!(element instanceof HTMLElement)) throw new Error('the tab to measure has no box')
  const strip = element.closest<HTMLElement>('[data-scope="scroll-area"][data-part="viewport"]')
  if (!strip) throw new Error('the tab to measure is not inside a scroll area viewport')
  const style = getComputedStyle(strip)
  const padding = {
    left: parseFloat(style.scrollPaddingLeft) || 0,
    right: parseFloat(style.scrollPaddingRight) || 0,
  }
  const {scrollLeft, scrollWidth, clientWidth, offsetWidth} = strip
  // oxlint-disable-next-line conciv/no-geometry-in-tests -- temporary diagnostic scaffolding: the reveal's own arithmetic is rects over the strip's scale, and this reports it to the CI log so a clipped tab says which term was wrong; it asserts nothing and goes once that is known
  const tab = {left: element.offsetLeft, width: element.offsetWidth, box: element.getBoundingClientRect()}
  // oxlint-disable-next-line conciv/no-geometry-in-tests -- temporary diagnostic scaffolding: see the reason above
  const box = strip.getBoundingClientRect()
  const scale = box.width / offsetWidth
  const left = (box.left - tab.box.left) / scale + padding.left
  const right = (tab.box.right - box.right) / scale + padding.right
  return {
    at,
    loadingdone,
    fontStatus: document.fonts.status,
    tabsInStrip: strip.querySelectorAll('[role="tab"]').length,
    strip: {scrollLeft, scrollWidth, clientWidth, offsetWidth, maxScrollLeft: scrollWidth - clientWidth},
    stripBox: {left: box.left, right: box.right, width: box.width},
    scale,
    tab: {offsetLeft: tab.left, offsetWidth: tab.width, left: tab.box.left, right: tab.box.right, width: tab.box.width},
    scrollPadding: padding,
    hiddenPastStripEdge: left > 0 ? -left : Math.max(right, 0),
  }
}

export function holdFonts(): {readonly arrive: () => Promise<void>; readonly loadingdone: () => number} {
  const held = document.createElement('style')
  held.setAttribute('data-conciv-fonts', '')
  document.head.append(held)
  let done = 0
  const count = () => {
    done += 1
  }
  document.fonts.addEventListener('loadingdone', count)
  onTestFinished(() => {
    document.fonts.removeEventListener('loadingdone', count)
    document.querySelector('style[data-conciv-fonts]')?.remove()
  })
  return {
    loadingdone: () => done,
    arrive: async () => {
      held.remove()
      registerFonts(CHAT_FONTS)
      await Promise.all(CHAT_FONTS.map((face) => document.fonts.load(`${face.weight} 1rem '${face.family}'`)))
      await document.fonts.ready
    },
  }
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
