import type {PlainLog} from '@internal/log'
import type {WidgetLog} from '@internal/log/client'
import {untrack} from 'solid-js'
import {render} from 'solid-js/web'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createMemoryHistory} from '@tanstack/solid-router'
import {Effect, type Deferred, type Scope} from 'effect'
import type {WidgetApi} from '@conciv/protocol/widget'
import {
  ConcivApp,
  WIDGET_LAYER,
  claimBrowserTab,
  createBrowserEngine,
  openBrowserDraftStore,
  readSessionStorage,
  type ClaimedTab,
  type Platform,
} from '@internal/frontend-defaults'
import {OpaqueEngine} from '@internal/frontend-app-api'
import type {ConcivSettingsInit, ConcivSurface} from '@conciv/types/config-types'
import type {ConcivInit} from './mount.js'
import {builtins} from './builtins.js'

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

function queryCore(log: PlainLog): string {
  const raw = new URLSearchParams(window.location.search).get('core')
  if (!raw) return ''
  try {
    const url = new URL(raw, window.location.origin)
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]'
    if (loopback || url.origin === window.location.origin) return raw
  } catch {}
  log.warn('ignoring non-loopback cross-origin ?core= api base', {action: 'widget'})
  return ''
}

function resolveApiBase(log: PlainLog): string {
  return window.__CONCIV_API_BASE__ ?? (metaContent('conciv-api-base') || queryCore(log)) ?? ''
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

function initialApiBase(init: ConcivInit, log: PlainLog): string | undefined {
  const apiBase = init.apiBase ?? resolveApiBase(log)
  if (!apiBase && (init.plugins ?? []).length > 0) return undefined
  return apiBase
}

type MountEngine = Pick<Platform, 'engine' | 'connect'> & {readonly dispose: () => void}

function givenEngine(ref: NonNullable<ConcivInit['engine']>): MountEngine {
  const {apiBase, connection} = OpaqueEngine.toInternal(ref)
  const bound: ReturnType<Platform['engine']> = {kind: 'bound', apiBase, connection}
  return {engine: () => bound, dispose: () => undefined}
}

function mountEngine(init: ConcivInit, log: WidgetLog): MountEngine {
  if (init.engine !== undefined) return givenEngine(init.engine)
  return createBrowserEngine({
    apiBase: initialApiBase(init, log.log),
    tokenSource: init.engineToken,
    timings: init.timings?.engine,
    logLayer: log.layer,
  })
}

export function claimWidgetTab(
  widget: string | undefined,
  log: PlainLog,
): Effect.Effect<ClaimedTab | undefined, never, Scope.Scope> {
  if (widget === undefined) return Effect.succeed(undefined)
  return claimBrowserTab({
    widget,
    storage: readSessionStorage(log),
    locks: typeof navigator === 'undefined' ? undefined : navigator.locks,
    log,
  })
}

export type MountInput = {
  readonly init: ConcivInit
  readonly el: HTMLElement
  readonly widget: Deferred.Deferred<WidgetApi>
  readonly claimed: ClaimedTab | undefined
  readonly log: WidgetLog
}

export function mountImpl({init, el, widget, claimed, log}: MountInput): () => void {
  const hostRouter = window.__TSR_ROUTER__
  const settings = init.settings ?? metaSettings()
  const engine = mountEngine(init, log)
  const host = document.createElement('div')
  host.setAttribute('data-conciv-root', '')
  el.appendChild(host)
  const shadow = createShadowRoot(host, settings.surface === 'dock' ? 'dock' : 'page')
  const servers = untrack(engine.engine).kind === 'servers'
  const platform: Platform = {
    engine: engine.engine,
    connect: engine.connect,
    navigation: servers
      ? {history: createMemoryHistory({initialEntries: [connectPath(settings)]})}
      : {widget: init.id, persist: claimed?.persist === true},
    browserTab: claimed?.tab,
    root: shadow.root,
    settings,
    plugins: init.plugins,
    builtins,
    grabProvider: init.grabProvider,
    loginCode: init.loginCode,
    log,
    widget,
    timings: init.timings,
    draftStore: openBrowserDraftStore,
  }
  const container = document.createElement('div')
  shadow.root.appendChild(container)
  const disposeApp = render(() => <ConcivApp platform={platform} />, container)
  window.__TSR_ROUTER__ = hostRouter
  return (): void => {
    shadow.dispose()
    try {
      disposeApp()
    } finally {
      engine.dispose()
      host.remove()
      window.__TSR_ROUTER__ = hostRouter
    }
  }
}
