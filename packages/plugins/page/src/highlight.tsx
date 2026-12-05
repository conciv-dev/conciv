import {Effect, Exit} from 'effect'
import {uniq} from 'es-toolkit'
import {Show, createMemo, onCleanup, untrack, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createEventListener, createEventSignal} from '@solid-primitives/event-listener'
import {createKeyHold} from '@tanstack/solid-hotkeys'
import {render} from 'solid-js/web'
import {Kbd, prefersReducedMotion} from '@conciv/ui-kit-system'
import {addRef, type Refs} from './snapshot.js'
import {describe, locate} from './react.js'
import type {PageEffect} from './operations.js'
import {CONCIV_UI_SELECTOR} from './conciv-ui.js'
import {openSource, type OpenedSource, type SourceOpener} from './open-source.js'
import {isHtml} from './elements.js'
import {insidePage, resolvePage, rootFrameLoad, type Page} from './page-root.js'

export type HighlightOptions = {
  opener: Omit<SourceOpener, 'locate'>
  toast: (title: string, variant: 'success' | 'error') => void
  root: () => string | undefined
}

type Hovered = {rect: DOMRect; tag: string; file: string | null; host: Element}

type AltPress = {id: symbol; whileEditing: boolean}

const SRC_SELECTOR = '[data-tsd-source]'
const GLIDE = 'transition-transform duration-[80ms] ease-chat'
const BOX =
  'fixed left-0 top-0 pointer-events-none rounded-chat-surface-sm bg-chat-accent-08 [outline:2px_solid_var(--chat-accent)] shadow-[0_0_0_1px_var(--chat-accent-line),0_0_16px_var(--chat-accent-20)]'
const LABEL =
  'fixed left-0 top-0 pointer-events-none inline-flex items-center pad-optical-1.5 max-w-[80vw] whitespace-nowrap -mt-1 text-[0.6875rem] font-chat-mono rounded-chat-surface-md bg-chat-panel border border-chat-line shadow-chat-lg'
const HINT =
  'fixed top-3 left-1/2 -translate-x-1/2 pointer-events-none inline-flex items-center pad-optical-1.5 rounded-chat-pill bg-chat-panel text-chat-text-2 border border-chat-line shadow-chat-lg text-xs'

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

function rootPage(root: () => string | undefined): Page | undefined {
  const exit = Effect.runSyncExit(resolvePage(root()))
  return Exit.isSuccess(exit) ? exit.value : undefined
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
  const loads = createEventSignal(document, 'load', true)
  const framePage = createMemo<Page | undefined>((previous) => {
    const event = loads()
    if (event === undefined) return rootPage(props.root)
    const loaded = Effect.runSyncExit(rootFrameLoad(props.root(), event))
    return Exit.isSuccess(loaded) ? loaded.value : previous
  })
  const views = createMemo(() => uniq([window, framePage()?.window ?? window]))

  const pointAt = (event: MouseEvent) => {
    const current = rootPage(props.root)
    const offset = current === undefined || event.view === window ? {x: 0, y: 0} : frameOffset(current)
    return {x: event.clientX + offset.x, y: event.clientY + offset.y}
  }

  const resolve = (x: number, y: number) => {
    last.x = x
    last.y = y
    const current = rootPage(props.root)
    const element = current === undefined ? null : elementAt(current, x, y)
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
    const result = await Effect.runPromise(openSource(opener, hovered.host))
    const out = OPEN_RESULT[result]
    props.toast(out.label(hovered.file ?? hovered.tag), out.variant)
  }

  const frame = {id: 0}
  const reposition = () => {
    cancelAnimationFrame(frame.id)
    frame.id = requestAnimationFrame(() => resolve(last.x, last.y))
  }

  createEventListener(
    views,
    'pointermove',
    (event) => {
      const at = pointAt(event)
      resolve(at.x, at.y)
    },
    true,
  )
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
  onCleanup(() => cancelAnimationFrame(frame.id))

  const glide = prefersReducedMotion() ? '' : GLIDE

  return (
    <>
      <div aria-hidden="true" data-conciv-capture class="cursor-crosshair pointer-events-auto inset-0 fixed" />
      <div role="status" class={HINT}>
        <span class="text-cap-box">Inspecting · click to open source ·</span>
        <Kbd>Esc</Kbd>
        <span class="text-cap-box">to exit</span>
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
                <span class="text-cap-box text-chat-accent font-semibold">{`<${hovered().tag}>`}</span>
                <Show when={hovered().file}>
                  <span class="text-cap-box text-chat-text-2 text-ellipsis overflow-hidden">{hovered().file}</span>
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
        <HighlightInspector opener={options.opener} toast={options.toast} root={options.root} onExit={exit} />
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
