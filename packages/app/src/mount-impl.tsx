import {log} from 'evlog'
import {untrack} from 'solid-js'
import {render} from 'solid-js/web'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createMemoryHistory} from '@tanstack/solid-router'
import {
  ConcivApp,
  WIDGET_LAYER,
  createBrowserEngine,
  openBrowserDraftStore,
  type BrowserEngine,
  type Platform,
  type PlatformEngine,
} from '@internal/frontend-defaults'
import type {ConcivSettingsInit, ConcivSurface} from '@conciv/types/config-types'
import type {ConcivInit} from './mount.js'
import {OpaqueEngineRef} from '@internal/frontend-defaults/engine-ref'
import {builtins, drivenBuiltins} from './builtins.js'

declare global {
  interface Window {
    __CONCIV_API_BASE__?: string
  }
}

const KEYBOARD_EVENTS = ['keydown', 'keypress', 'keyup'] as const

const EDITABLE_TAGS: readonly string[] = ['INPUT', 'TEXTAREA', 'SELECT']

const SELECTING_ATTRIBUTE = 'data-conciv-selecting'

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
  log.warn({action: 'widget', message: 'ignoring non-loopback cross-origin ?core= api base'})
  return ''
}

function resolveApiBase(): string {
  return window.__CONCIV_API_BASE__ ?? (metaContent('conciv-api-base') || queryCore()) ?? ''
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

function connectPath(settings: ConcivSettingsInit): string {
  return settings.defaultOpen === true ? '/panel/connect?open=true' : '/panel/connect'
}

function isEditableInsideWidget(root: ShadowRoot, target: EventTarget | undefined): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (!root.contains(target)) return false
  return EDITABLE_TAGS.includes(target.tagName) || target.isContentEditable
}

function keepEditableKeysOffTheHostPage(root: ShadowRoot): Array<() => void> {
  const guard = (event: KeyboardEvent) => {
    if (!isEditableInsideWidget(root, event.composedPath()[0])) return
    event.stopPropagation()
  }
  return KEYBOARD_EVENTS.map((type) => makeEventListener(document, type, guard))
}

function registerSelectionContainment(): void {
  if (document.querySelector('style[data-conciv-selection]')) return
  const style = document.createElement('style')
  style.setAttribute('data-conciv-selection', '')
  style.textContent = `html[${SELECTING_ATTRIBUTE}],html[${SELECTING_ATTRIBUTE}] *{user-select:none !important}`
  document.head.appendChild(style)
}

function keepSelectionInsideTheWidget(host: HTMLElement, root: ShadowRoot): Array<() => void> {
  const release = () => {
    document.documentElement.removeAttribute(SELECTING_ATTRIBUTE)
    host.style.removeProperty('user-select')
  }
  return [
    makeEventListener(root, 'pointerdown', () => {
      host.style.setProperty('user-select', 'text', 'important')
      document.documentElement.setAttribute(SELECTING_ATTRIBUTE, '')
    }),
    makeEventListener(document, 'pointerup', release),
    makeEventListener(document, 'pointercancel', release),
    makeEventListener(document, 'dragstart', release),
    makeEventListener(window, 'blur', release),
    release,
  ]
}

function placeHost(host: HTMLElement, surface: ConcivSurface): void {
  host.style.pointerEvents = 'none'
  if (surface === 'dock') {
    host.style.display = 'block'
    host.style.position = 'relative'
    host.style.width = '100%'
    host.style.height = '100%'
    host.style.contain = 'layout'
    return
  }
  host.style.position = 'fixed'
  host.style.inset = '0'
  host.style.zIndex = String(WIDGET_LAYER)
}

function createShadowRoot(host: HTMLElement, surface: ConcivSurface): {root: ShadowRoot; dispose: () => void} {
  registerSelectionContainment()
  placeHost(host, surface)
  const root = host.attachShadow({mode: 'open'})
  const releases = [...keepEditableKeysOffTheHostPage(root), ...keepSelectionInsideTheWidget(host, root)]
  return {
    root,
    dispose: () => {
      for (const release of releases) release()
    },
  }
}

function initialApiBase(init: ConcivInit): string | undefined {
  const apiBase = init.apiBase ?? resolveApiBase()
  if (!apiBase && (init.plugins ?? []).length > 0) return undefined
  return apiBase
}

type BoundRef = (typeof OpaqueEngineRef)['TInternal']

type MountedEngine = {readonly engine: Platform['engine']; readonly browser: BrowserEngine | undefined}

function mountedEngine(init: ConcivInit, ref: BoundRef | undefined): MountedEngine {
  if (ref === undefined) {
    const browser = createBrowserEngine({
      apiBase: initialApiBase(init),
      tokenSource: init.engineToken,
      timings: init.timings?.engine,
    })
    return {engine: browser.engine, browser}
  }
  const bound: PlatformEngine = {kind: 'bound', apiBase: ref.apiBase, connection: ref.connection}
  return {engine: () => bound, browser: undefined}
}

function initialNavigation(
  ref: BoundRef | undefined,
  servers: boolean,
  settings: ConcivSettingsInit,
): Platform['navigation'] {
  if (ref?.history !== undefined) return {history: ref.history}
  return servers ? {history: createMemoryHistory({initialEntries: [connectPath(settings)]})} : 'tab'
}

export function mountImpl(
  init: ConcivInit,
  el: HTMLElement,
): {ready: Promise<void>; root: ShadowRoot; teardown: () => void; rebind: (apiBase: string) => Promise<void>} {
  const hostRouter = window.__TSR_ROUTER__
  const settings = init.settings ?? metaSettings()
  const ref = init.engine === undefined ? undefined : OpaqueEngineRef.toInternal(init.engine)
  const host = document.createElement('div')
  host.setAttribute('data-conciv-root', '')
  el.appendChild(host)
  const shadow = createShadowRoot(host, settings.surface === 'dock' ? 'dock' : 'page')
  const {engine, browser} = mountedEngine(init, ref)
  const servers = untrack(engine).kind === 'servers'
  const interactive = Promise.withResolvers<void>()
  const platform: Platform = {
    engine,
    ...(browser === undefined ? {} : {connect: browser.connect}),
    navigation: initialNavigation(ref, servers, settings),
    root: shadow.root,
    settings,
    plugins: init.plugins,
    builtins: ref?.drive === true ? drivenBuiltins : builtins,
    grabProvider: init.grabProvider,
    onInteractive: interactive.resolve,
    timings: init.timings,
    draftStore: openBrowserDraftStore,
  }
  const container = document.createElement('div')
  shadow.root.appendChild(container)
  const disposeApp = render(() => <ConcivApp platform={platform} />, container)
  window.__TSR_ROUTER__ = hostRouter
  const state = {disposed: false}
  const rebind = async (apiBase: string): Promise<void> => {
    await interactive.promise
    if (state.disposed || servers) return
    const work: Promise<unknown>[] = []
    window.dispatchEvent(
      new CustomEvent('conciv:rebind', {
        detail: {apiBase, waitUntil: (promise: Promise<unknown>) => work.push(promise)},
      }),
    )
    await Promise.all(work)
  }
  const teardown = (): void => {
    state.disposed = true
    shadow.dispose()
    try {
      disposeApp()
    } finally {
      browser?.dispose()
      host.remove()
      window.__TSR_ROUTER__ = hostRouter
      interactive.resolve()
    }
  }
  return {ready: interactive.promise, root: shadow.root, teardown, rebind}
}
