import {uniq} from 'es-toolkit'
import {render} from 'solid-js/web'
import {isHtml} from './elements.js'
import {createStore} from 'solid-js/store'
import {describe, locate} from './react.js'
import {pageWarning} from './page-warning.js'
import {addRef, type Refs} from './snapshot.js'
import type {PageEffect} from './operations.js'
import {CONCIV_UI_SELECTOR} from './conciv-ui.js'
import {createKeyHold} from '@tanstack/solid-hotkeys'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import {Kbd, prefersReducedMotion} from '@conciv/ui-kit-system'
import {createMemo, type JSX, onCleanup, Show, untrack} from 'solid-js'
import {insidePage, type Page, resolvePage, rootFrameLoad} from './page-root.js'
import {type OpenedSource, openSource, type SourceOpener} from './open-source.js'
import {createEventListener, createEventSignal} from '@solid-primitives/event-listener'

export type HighlightOptions = {
  log: BaseContext['log']
  opener: Omit<SourceOpener, 'locate'>
  toast: (title: string, variant: 'success' | 'error') => void
  root: () => string | undefined
}

type Hovered = {rect: DOMRect; tag: string; file: string | null; host: Element}

type AltPress = {id: symbol; whileEditing: boolean}

const SRC_SELECTOR = '[data-tsd-source]'
const GLIDE = 'transition-transform duration-80 ease-out'
const BOX = 'fixed left-0 top-0 pointer-events-none rounded-md bg-primary-soft outline-focus shadow-chat-pick'
const LABEL =
  'fixed left-0 -top-1 pointer-events-none inline-flex items-center pad-optical-1.5 max-w-80vw whitespace-nowrap text-xs font-mono rounded-lg bg-base border border-base shadow-lg'
const HINT =
  'fixed top-3 left-1/2 -translate-x-1/2 pointer-events-none inline-flex items-center pad-optical-1.5 rounded-pill bg-base color-muted border border-base shadow-lg text-sm'

const OPEN_RESULT: Record<OpenedSource, {variant: 'success' | 'error'; label: (target: string) => string}> = {
  opened: {variant: 'success', label: (target) => `Opened ${target}`},
  'no-source': {variant: 'error', label: () => 'No source for this element'},
  failed: {variant: 'error', label: () => 'Couldn’t open'},
}

function frameOffset(page: Page): {x: number; y: number} {
  const frame = page.window === window ? null : page.window.frameElement
  if (frame === null) return {x: 0, y: 0}
  const rect = frame.getBoundingClientRect()
  return {x: rect.left + frame.clientLeft, y: rect.top + frame.clientTop}
}

function elementAt(page: Page, x: number, y: number): Element | null {
  const offset = frameOffset(page)
  return (
    page.document
      .elementsFromPoint(x - offset.x, y - offset.y)
      .find((element) => !element.closest(CONCIV_UI_SELECTOR) && insidePage(page, element)) ?? null
  )
}

function topRect(page: Page, element: Element): DOMRect {
  const offset = frameOffset(page)
  const rect = element.getBoundingClientRect()
  return new DOMRect(rect.x + offset.x, rect.y + offset.y, rect.width, rect.height)
}

const isEditing = (): boolean => {
  const element = document.activeElement
  if (element === null || !isHtml(element)) return false
  return element.isContentEditable || element.tagName === 'INPUT' || element.tagName === 'TEXTAREA'
}

function HighlightInspector(props: HighlightOptions & {onExit: () => void}): JSX.Element {
  const refs: Refs = {map: new Map(), n: 0}
  const [state, setState] = createStore<{hovered: Hovered | null}>({hovered: null})
  const last = {x: -1, y: -1}
  const closing = new AbortController()
  const log = untrack(() => props.log)
  const warnRoot = pageWarning(log, 'the inspector could not read the page root')
  const warnOpen = pageWarning(log, 'the inspector could not open the source')
  const rootPage = (event?: Event): Page | null | undefined => {
    try {
      return event ? rootFrameLoad(props.root(), event) : resolvePage(props.root())
    } catch (cause) {
      warnRoot({cause})
      return undefined
    }
  }
  const loads = createEventSignal(document, 'load', true)
  const framePage = createMemo<Page | null | undefined>((previous) => {
    const event = loads()
    return event ? (rootPage(event) ?? previous) : rootPage()
  })
  const views = createMemo(() => uniq([window, framePage()?.window ?? window]))

  const resolve = (event?: MouseEvent) => {
    const current = rootPage()
    if (event) {
      const offset = !current || event.view === window ? {x: 0, y: 0} : frameOffset(current)
      last.x = event.clientX + offset.x
      last.y = event.clientY + offset.y
    }
    const element = current && elementAt(current, last.x, last.y)
    const target = element?.closest(SRC_SELECTOR) ?? element
    if (!current || !target) return setState('hovered', null)
    const {file} = describe(target)
    setState('hovered', {rect: topRect(current, target), tag: target.tagName.toLowerCase(), file, host: target})
  }

  const open = async (event: MouseEvent) => {
    const hovered = state.hovered
    if (!hovered) return
    event.preventDefault()
    event.stopPropagation()
    const opener = {...props.opener, locate: (element: Element) => locate(element, (ref) => addRef(ref, refs))}
    const result = await openSource(opener, {element: hovered.host, signal: closing.signal}).catch(
      (cause: unknown): OpenedSource => {
        if (!closing.signal.aborted) warnOpen({cause})
        return 'failed'
      },
    )
    if (closing.signal.aborted) return
    const out = OPEN_RESULT[result]
    props.toast(out.label(hovered.file ?? hovered.tag), out.variant)
  }

  const frame = {id: 0}
  const reposition = () => {
    cancelAnimationFrame(frame.id)
    frame.id = requestAnimationFrame(() => resolve())
  }

  createEventListener(views, 'pointermove', resolve, true)
  createEventListener(views, 'click', (event) => void open(event), true)
  createEventListener(
    views,
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      props.onExit()
    },
    true,
  )
  createEventListener(views, 'scroll', reposition, true)
  createEventListener(views, 'resize', reposition)
  onCleanup(() => {
    closing.abort()
    cancelAnimationFrame(frame.id)
  })

  const glide = prefersReducedMotion() ? '' : GLIDE

  return (
    <>
      <div aria-hidden="true" data-conciv-capture class="cursor-crosshair pointer-events-auto inset-0 fixed" />
      <div role="status" class={HINT}>
        <span class="text-cap-box">
          Inspecting · click to open source · <Kbd>Esc</Kbd> to exit
        </span>
      </div>
      <div aria-hidden="true" class="contents">
        <Show when={state.hovered}>
          {(hovered) => (
            <>
              <div
                class={`${BOX}  ${glide}`}
                style={{
                  transform: `translate(${hovered().rect.left}px, ${hovered().rect.top}px)`,
                  width: `${hovered().rect.width}px`,
                  height: `${hovered().rect.height}px`,
                }}
              />
              <div
                class={`${LABEL}  ${glide}`}
                style={{transform: `translate(${hovered().rect.left}px, ${hovered().rect.top}px) translateY(-100%)`}}
              >
                <span class="text-cap-box color-primary font-semibold">{`<${hovered().tag}>`}</span>
                <Show when={hovered().file}>
                  <span class="text-cap-box color-muted text-ellipsis overflow-hidden">{hovered().file}</span>
                </Show>
              </div>
            </>
          )}
        </Show>
      </div>
    </>
  )
}

export function makeHighlight(options: HighlightOptions): {
  effect: PageEffect
  mount: (element: HTMLElement) => () => void
} {
  const [state, setState] = createStore<{driven: boolean; exitedPress: symbol | null}>({
    driven: false,
    exitedPress: null,
  })

  const HighlightLayer = (): JSX.Element => {
    const altHeld = createKeyHold('Alt')
    const press = createMemo<AltPress | undefined>((previous) => {
      if (!altHeld()) return undefined
      return previous ?? {id: Symbol('alt press'), whileEditing: untrack(isEditing)}
    }, undefined)
    const inspecting = createMemo(() => {
      const current = press()
      return current !== undefined && !current.whileEditing && state.exitedPress !== current.id
    })
    const exit = () => setState({driven: false, exitedPress: press()?.id ?? null})

    return (
      <Show when={state.driven || inspecting()}>
        <HighlightInspector {...options} onExit={exit} />
      </Show>
    )
  }

  const mount = (element: HTMLElement) => render(() => <HighlightLayer />, element)

  return {
    effect: {
      name: 'highlight',
      description: 'outline the element under the pointer and open its source on click',
      set: (enabled) => setState('driven', enabled),
      enabled: () => state.driven,
    },
    mount,
  }
}
