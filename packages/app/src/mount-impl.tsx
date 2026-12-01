import {log} from 'evlog'
import {Cause, Deferred, Effect, Exit, Fiber, Scope} from 'effect'
import {widgetErrors} from '@conciv/errors'
import {untrack} from 'solid-js'
import {render} from 'solid-js/web'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createMemoryHistory} from '@tanstack/solid-router'
import {
  ConcivApp,
  WIDGET_LAYER,
  createBrowserEngine,
  OpaqueWidgetApp,
  openBrowserDraftStore,
  type InternalWidgetApp,
  type Platform,
} from '@internal/frontend-defaults'
import type {ConcivSettingsInit, ConcivSurface} from '@conciv/types/config-types'
import type {ConcivInit, Engine, Panel} from './mount.js'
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

function runCall(app: InternalWidgetApp, id: string, method: string, args: readonly unknown[]): Promise<unknown> {
  const panel: (typeof Panel)['T'] = app.panel
  const engine: (typeof Engine)['T'] = app.engine
  if (id === 'panel' && (method === 'open' || method === 'close' || method === 'toggle')) return panel[method]()
  const [apiBase] = args
  if (id === 'engine' && method === 'rebind' && typeof apiBase === 'string') return engine.rebind(apiBase)
  return Promise.reject(widgetErrors.UNKNOWN_API({id, method}))
}

export function mountImpl(
  init: ConcivInit,
  el: HTMLElement,
  instance: string,
): {
  ready: Promise<void>
  root: ShadowRoot
  teardown: () => void
  call: (id: string, method: string, args: readonly unknown[]) => Promise<unknown>
} {
  const hostRouter = window.__TSR_ROUTER__
  const settings = init.settings ?? metaSettings()
  const host = document.createElement('div')
  host.setAttribute('data-conciv-root', '')
  el.appendChild(host)
  const shadow = createShadowRoot(host, settings.surface === 'dock' ? 'dock' : 'page')
  const engine = createBrowserEngine({
    apiBase: initialApiBase(init),
    tokenSource: init.engineToken,
    timings: init.timings?.engine,
  })
  const servers = untrack(engine.engine).kind === 'servers'
  const interactive = Promise.withResolvers<void>()
  const scope = Scope.makeUnsafe()
  const app = Deferred.makeUnsafe<InternalWidgetApp>()
  const platform: Platform = {
    instance,
    ref: (handed) => Deferred.doneUnsafe(app, Effect.succeed(OpaqueWidgetApp.toInternal(handed))),
    engine: engine.engine,
    connect: engine.connect,
    navigation: servers ? {history: createMemoryHistory({initialEntries: [connectPath(settings)]})} : 'tab',
    root: shadow.root,
    settings,
    plugins: init.plugins,
    builtins,
    grabProvider: init.grabProvider,
    onInteractive: interactive.resolve,
    timings: init.timings,
    draftStore: openBrowserDraftStore,
  }
  const container = document.createElement('div')
  shadow.root.appendChild(container)
  const disposeApp = render(() => <ConcivApp platform={platform} />, container)
  window.__TSR_ROUTER__ = hostRouter
  const call = (id: string, method: string, args: readonly unknown[]): Promise<unknown> =>
    Effect.runPromise(
      Effect.forkIn(
        Deferred.await(app).pipe(
          Effect.flatMap((ready) =>
            Effect.tryPromise({try: () => runCall(ready, id, method, args), catch: (cause) => cause}),
          ),
        ),
        scope,
      ).pipe(
        Effect.flatMap(Fiber.join),
        Effect.catchCause((cause) =>
          Cause.hasInterruptsOnly(cause) ? Effect.fail(widgetErrors.UNMOUNTED()) : Effect.failCause(cause),
        ),
      ),
    )
  const teardown = (): void => {
    Effect.runFork(Scope.close(scope, Exit.void))
    shadow.dispose()
    try {
      disposeApp()
    } finally {
      engine.dispose()
      host.remove()
      window.__TSR_ROUTER__ = hostRouter
      interactive.resolve()
    }
  }
  return {ready: interactive.promise, root: shadow.root, teardown, call}
}
