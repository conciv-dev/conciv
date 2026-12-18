import {createContext, createMemo, onCleanup, useContext, type Accessor, type JSX, type ParentProps} from 'solid-js'
import {insert} from 'solid-js/web'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createElementSize, createWindowSize, type Size} from '@solid-primitives/resize-observer'
import {widgetErrors} from '@conciv/errors'
import type {ConcivSurface} from '@conciv/types/config-types'
import {CHAT_FONTS} from '@conciv/ui-kit-chat/theme/fonts'
import {isPhoneBox} from '@internal/frontend-app-api/lib/media-query'
import {registerFonts, registerWind4Properties} from '../lib/shadow.js'
import {widgetSheet} from '../lib/widget-styles.js'
import {WIDGET_LAYER} from '../lib/widget-layer.js'
import {usePlatform, type Platform} from './platform.js'

type PageHost = {
  readonly root: ShadowRoot | Document
  readonly size: Readonly<Size>
  readonly phone: Accessor<boolean>
}

const PageHostContext = createContext<PageHost>()

const KEYBOARD_EVENTS = ['keydown', 'keypress', 'keyup'] as const

const EDITABLE_TAGS: readonly string[] = ['INPUT', 'TEXTAREA', 'SELECT']

const SELECTING_ATTRIBUTE = 'data-conciv-selecting'

const PAGE_TAGS = ['data-conciv-selection', 'data-conciv-fonts', 'data-conciv-properties'] as const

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
}

function registerSelectionContainment(): void {
  if (document.querySelector('style[data-conciv-selection]')) return
  const style = document.createElement('style')
  style.setAttribute('data-conciv-selection', '')
  style.textContent = `html[${SELECTING_ATTRIBUTE}],html[${SELECTING_ATTRIBUTE}] *{user-select:none !important}`
  document.head.appendChild(style)
}

function removePageTagsOnceNoWidgetIsLeft(): void {
  if (document.querySelector('[data-conciv-root]')) return
  for (const tag of PAGE_TAGS) document.querySelector(`style[${tag}]`)?.remove()
}

function openHostElement(host: Extract<Platform['host'], {kind: 'element'}>): ShadowRoot {
  const element = document.createElement('div')
  element.setAttribute('data-conciv-root', '')
  host.el.appendChild(element)
  placeHost(element, host.surface)
  const root = element.attachShadow({mode: 'open'})
  keepEditableKeysOffTheHostPage(root)
  keepSelectionInsideTheWidget(element, root)
  registerSelectionContainment()
  onCleanup(() => {
    element.remove()
    document.documentElement.removeAttribute(SELECTING_ATTRIBUTE)
  })
  return root
}

function createPageHost(root: ShadowRoot | Document, host: Element | null): PageHost {
  const size: Readonly<Size> = host === null ? createWindowSize() : createElementSize(host)
  const phone = createMemo<boolean>(() => isPhoneBox(size))
  return {root, size, phone}
}

export function PageHostProvider(props: ParentProps): JSX.Element {
  const host = usePlatform().host
  registerFonts(CHAT_FONTS)
  if (host.kind === 'document') {
    const page = createPageHost(document, null)
    return <PageHostContext.Provider value={page}>{props.children}</PageHostContext.Provider>
  }
  onCleanup(removePageTagsOnceNoWidgetIsLeft)
  const root = host.kind === 'shadow' ? host.root : openHostElement(host)
  root.adoptedStyleSheets = [widgetSheet()]
  registerWind4Properties()
  const page = createPageHost(root, root.host)
  insert(root, () => <PageHostContext.Provider value={page}>{props.children}</PageHostContext.Provider>)
  return undefined
}

export function usePageHost() {
  const value = useContext(PageHostContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook: 'usePageHost', provider: 'PageHost'})
  return value
}
