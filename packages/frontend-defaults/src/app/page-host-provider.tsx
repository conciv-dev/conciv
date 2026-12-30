import {insert} from 'solid-js/web'
import {createStore} from 'solid-js/store'
import {widgetErrors} from '@conciv/errors'
import {widgetSheet} from '../lib/widget-styles.js'
import {WIDGET_LAYER} from '../lib/widget-layer.js'
import {LayerHostContext} from '@conciv/ui-kit-system'
import {type Platform, usePlatform} from './platform.js'
import {CHAT_FONTS} from '@conciv/ui-kit-chat/theme/fonts'
import type {ConcivSurface} from '@conciv/types/config-types'
import {makeEventListener} from '@solid-primitives/event-listener'
import {isPhoneBox} from '@internal/frontend-app-api/lib/media-query'
import {registerFonts, registerWind4Properties} from '../lib/shadow.js'
import {type Accessor, createContext, type JSX, onCleanup, type ParentProps, untrack, useContext} from 'solid-js'
import {createElementSize, createWindowSize, getElementSize, getWindowSize} from '@solid-primitives/resize-observer'

type PageHost = {
  readonly root: ShadowRoot | Document
  readonly width: Accessor<number>
  readonly height: Accessor<number>
  readonly phone: Accessor<boolean>
  readonly settled: Accessor<boolean>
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

function pageHost(root: ShadowRoot | Document): PageHost {
  const element = root instanceof ShadowRoot ? root.host : null
  const size = element ? createElementSize(element) : createWindowSize()
  const readNow = (): {width: number | null; height: number | null} =>
    element ? getElementSize(element) : getWindowSize()
  const settled = (): boolean =>
    untrack(() => {
      const now = readNow()
      return now.width === size.width && now.height === size.height
    })
  return {root, width: () => size.width, height: () => size.height, phone: () => isPhoneBox(size), settled}
}

export function PageHostProvider(props: ParentProps): JSX.Element {
  const host = usePlatform().host
  registerFonts(CHAT_FONTS)
  if (host.kind === 'document') {
    const [page, setPage] = createStore<{layer: HTMLElement | undefined}>({layer: undefined})
    const layer = createMemo(() => page.layer)
    return (
      <PageHostContext.Provider value={pageHost(document)}>
        <LayerHostContext.Provider value={layer}>
          <div class="contents" ref={(element) => setPage('layer', element)}>
            {props.children}
          </div>
        </LayerHostContext.Provider>
      </PageHostContext.Provider>
    )
  }
  onCleanup(removePageTagsOnceNoWidgetIsLeft)
  const root = host.kind === 'shadow' ? host.root : openHostElement(host)
  root.adoptedStyleSheets = [widgetSheet()]
  registerWind4Properties()
  const page = pageHost(root)
  insert(root, () => <PageHostContext.Provider value={page}>{props.children}</PageHostContext.Provider>)
  return undefined
}

export function usePageHost() {
  const value = useContext(PageHostContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook: 'usePageHost', provider: 'PageHost'})
  return value
}
