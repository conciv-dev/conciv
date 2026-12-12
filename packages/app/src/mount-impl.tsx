import {Show, createResource, onCleanup, untrack} from 'solid-js'
import {insert, render} from 'solid-js/web'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createMemoryHistory} from '@tanstack/solid-router'
import {Effect, Exit, Scope} from 'effect'
import {widgetErrors} from '@conciv/errors'
import {WidgetId} from '@conciv/protocol/schema/browser-tab'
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

function keepEditableKeysOffTheHostPage(root: ShadowRoot): void {
  const guard = (event: KeyboardEvent) => {
    if (!isEditableInsideWidget(root, event.composedPath()[0])) return
    event.stopPropagation()
  }
  for (const type of KEYBOARD_EVENTS) makeEventListener(document, type, guard)
}

function registerSelectionContainment(): void {
  if (document.querySelector('style[data-conciv-selection]')) return
  const style = document.createElement('style')
  style.setAttribute('data-conciv-selection', '')
  style.textContent = `html[${SELECTING_ATTRIBUTE}],html[${SELECTING_ATTRIBUTE}] *{user-select:none !important}`
  document.head.appendChild(style)
}

function keepSelectionInsideTheWidget(host: HTMLElement, root: ShadowRoot): void {
  const release = () => {
    document.documentElement.removeAttribute(SELECTING_ATTRIBUTE)
    host.style.removeProperty('user-select')
  }
  makeEventListener(root, 'pointerdown', () => {
    host.style.setProperty('user-select', 'text', 'important')
    document.documentElement.setAttribute(SELECTING_ATTRIBUTE, '')
  })
  makeEventListener(document, 'pointerup', release)
  makeEventListener(document, 'pointercancel', release)
  makeEventListener(document, 'dragstart', release)
  makeEventListener(window, 'blur', release)
  onCleanup(release)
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

function createShadowRoot(host: HTMLElement, surface: ConcivSurface): ShadowRoot {
  registerSelectionContainment()
  placeHost(host, surface)
  const root = host.attachShadow({mode: 'open'})
  keepEditableKeysOffTheHostPage(root)
  keepSelectionInsideTheWidget(host, root)
  return root
}

function initialApiBase(init: ConcivInit): string | undefined {
  const apiBase = init.apiBase ?? resolveApiBase()
  if (!apiBase && (init.plugins ?? []).length > 0) return undefined
  return apiBase
}

type MountEngine = Pick<Platform, 'engine' | 'connect'> & {readonly dispose: () => void}

function givenEngine(ref: NonNullable<ConcivInit['engine']>): MountEngine {
  const {apiBase, connection} = OpaqueEngine.toInternal(ref)
  const bound: ReturnType<Platform['engine']> = {kind: 'bound', apiBase, connection}
  return {engine: () => bound, dispose: () => undefined}
}

function mountEngine(init: ConcivInit): MountEngine {
  if (init.engine !== undefined) return givenEngine(init.engine)
  return createBrowserEngine({
    apiBase: initialApiBase(init),
    tokenSource: init.engineToken,
    timings: init.timings?.engine,
  })
}

function tabStorage(): Storage | undefined {
  try {
    return readSessionStorage()
  } catch (error) {
    reportError(error)
    return undefined
  }
}

function claimWidgetTab(widget: string | undefined): Effect.Effect<ClaimedTab | undefined, never, Scope.Scope> {
  if (widget === undefined) return Effect.succeed(undefined)
  return claimBrowserTab({
    widget,
    storage: tabStorage(),
    locks: typeof navigator === 'undefined' ? undefined : navigator.locks,
  })
}

export function mountImpl(el: HTMLElement, init: ConcivInit): () => void {
  const host = document.createElement('div')
  return render(() => {
    if (!WidgetId.optional().safeParse(init.id).success) throw widgetErrors.INVALID_ID()
    const engine = mountEngine(init)
    onCleanup(engine.dispose)
    const hostRouter = window.__TSR_ROUTER__
    onCleanup(() => {
      window.__TSR_ROUTER__ = hostRouter
    })
    const settings = init.settings ?? metaSettings()
    host.setAttribute('data-conciv-root', '')
    el.appendChild(host)
    onCleanup(() => host.remove())
    const root = createShadowRoot(host, settings.surface === 'dock' ? 'dock' : 'page')
    const container = document.createElement('div')
    root.appendChild(container)
    const tabScope = Effect.runSync(Scope.make())
    onCleanup(() => Effect.runFork(Scope.close(tabScope, Exit.void)))
    const [claim] = createResource(() => Effect.runPromise(claimWidgetTab(init.id).pipe(Scope.provide(tabScope))))
    const servers = untrack(engine.engine).kind === 'servers'
    insert(container, () => (
      <Show when={claim.state === 'ready' && {claimed: claim()}}>
        {(answered) => {
          const claimed = answered().claimed
          const app = (
            <ConcivApp
              platform={{
                engine: engine.engine,
                connect: engine.connect,
                navigation: servers
                  ? {history: createMemoryHistory({initialEntries: [connectPath(settings)]})}
                  : {widget: init.id, persist: claimed?.persist === true},
                browserTab: claimed?.tab,
                root,
                settings,
                plugins: init.plugins,
                builtins,
                grabProvider: init.grabProvider,
                loginCode: init.loginCode,
                logRedact: init.logRedact,
                host: el,
                timings: init.timings,
                draftStore: openBrowserDraftStore,
              }}
            />
          )
          window.__TSR_ROUTER__ = hostRouter
          return app
        }}
      </Show>
    ))
  }, host)
}
