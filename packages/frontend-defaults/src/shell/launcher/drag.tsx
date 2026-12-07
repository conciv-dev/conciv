import {Show, createEffect, createSignal, on, onCleanup, onMount, untrack, type Accessor, type JSX} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import {clamp} from 'es-toolkit'
import {TooltipIconButton, prefersReducedMotion} from '@conciv/ui-kit-system'
import type {LayerStack} from '@internal/frontend-app-api/lib/layers'
import {morph} from '../../lib/morph.js'
import {launcherUnder} from '../panel/size.js'
import {createLauncherGesture} from './gesture.js'
import {viewportHeight, viewportWidth, type Box, type LauncherLayout} from './layout.js'
import type {Kept} from './kept.js'
import {
  DRAG_THRESHOLD,
  createLauncherSpot,
  directionCorner,
  dockMarkStyle,
  quadrantCorner,
  type DockSide,
  type LauncherDock,
  type Spot,
  type TriggerCoords,
  type TriggerCorner,
  type TriggerEdge,
} from './spot.js'

const DOCK_PULL_RESISTANCE = 1 / 3
const DOCK_BREAKAWAY = 80
const NUDGE = 16

function holds(active: Element): boolean {
  return active.closest('[data-holds]') !== null
}

const LAUNCHER_PLACE = 'fixed right-4 bottom-4 w-max pointer-events-auto touch-none select-none rounded-chat-pill'
const LAUNCHER_FOOT = 'flex !rounded-none border border-chat-line bg-chat-panel cursor-grab active:cursor-grabbing'
const LAUNCHER_MAGNETIC = 'ring-2 ring-chat-accent'
const LAUNCHER_PREVIEWING = 'opacity-0 pointer-events-none'
const LAUNCHER_STOWED = 'invisible'
const MARK =
  'fixed pointer-events-none z-2147483646 border-chat-accent bg-chat-accent opacity-32 transition-opacity duration-150 ease-chat starting:opacity-0 motion-reduce:transition-none'
const HOT_CORNER_AT: Record<TriggerCorner, string> = {
  'top-left': 'size-28 top-0 left-0 rounded-br-full border-b-2 border-r-2',
  'top-right': 'size-28 top-0 right-0 rounded-bl-full border-b-2 border-l-2',
  'bottom-left': 'size-28 bottom-0 left-0 rounded-tr-full border-t-2 border-r-2',
  'bottom-right': 'size-28 bottom-0 right-0 rounded-tl-full border-t-2 border-l-2',
}
const DOCK_MARK_AT: Record<DockSide, string> = {
  left: 'inset-y-0 left-0 border-r-2',
  right: 'inset-y-0 right-0 border-l-2',
}
const EDGE_TAB = 'fixed z-2147483647 shadow-chat-lg touch-none select-none before:content-empty before:absolute'
const EDGE_TAB_AT: Record<TriggerEdge, string> = {
  left: 'left-0 w-4.5 h-11 flex-col rounded-l-none before:inset-y-0 before:left-0 before:w-11',
  right: 'right-0 w-4.5 h-11 flex-col rounded-r-none before:inset-y-0 before:right-0 before:w-11',
  top: 'top-0 w-11 h-4.5 rounded-t-none before:inset-x-0 before:top-0 before:h-11',
  bottom: 'bottom-0 w-11 h-4.5 rounded-b-none before:inset-x-0 before:bottom-0 before:h-11',
}
const EDGE_TAB_PREVIEW = 'opacity-60 pointer-events-none'
const EDGE_TAB_LIVE = 'pointer-events-auto'
const EDGE_TAB_HIDDEN = 'invisible pointer-events-none'
const EDGE_CHEVRON: Record<TriggerEdge, string> = {
  left: 'size-3',
  top: 'size-3 rotate-90',
  right: 'size-3 rotate-180',
  bottom: 'size-3 -rotate-90',
}
const EDGE_LOCK_SHOWN = 'edge-lock-track edge-lock-shown'
const EDGE_LOCK_GONE = 'edge-lock-track edge-lock-gone'
const EDGE_LOCK_CELL = 'min-h-0 min-w-0 overflow-hidden'
const EDGE_LOCK_BADGE = 'flex size-4 items-center justify-center rounded-chat-pill bg-chat-panel text-chat-warn'
const EDGE_LOCK_GAP: Record<TriggerEdge, string> = {
  left: 'block pb-1',
  right: 'block pb-1',
  top: 'block pe-1',
  bottom: 'block pe-1',
}
export const LOCKED_LABEL = 'Unauthorized. Authorize conciv'
const EDGE_TOOLTIP_SIDE: Record<TriggerEdge, TriggerEdge> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
}

function edgeTabState(options: {live: boolean; onSide: boolean}): string {
  if (options.live) return EDGE_TAB_LIVE
  return options.onSide ? EDGE_TAB_HIDDEN : EDGE_TAB_PREVIEW
}

export function createLauncherDrag() {
  const [carriedFrom, setCarriedFrom] = createSignal<TriggerCoords | null>(null)
  const [plainDrags, setPlainDrags] = createSignal(0)
  const mounted: {
    launcher: ((input: {event: PointerEvent; carry: DOMRect | null}) => void) | null
    dock: ((event: PointerEvent) => void) | null
  } = {launcher: null, dock: null}
  return {
    carriedFrom,
    plainDrags,
    setCarriedFrom,
    setPlainDrags,
    mounted,
    dragLauncherFrom: (input: {event: PointerEvent; panel: DOMRect}) =>
      mounted.launcher?.({event: input.event, carry: input.panel}),
    dragFromDock: (event: PointerEvent) => mounted.dock?.(event),
  }
}

export type LauncherDrag = ReturnType<typeof createLauncherDrag>

function arrowStep(options: {key: string; back: string; forward: string}): number {
  if (options.key === options.back) return -1
  if (options.key === options.forward) return 1
  return 0
}

function travelled(options: {from: TriggerCoords; event: PointerEvent}): number {
  return Math.hypot(options.event.clientX - options.from.x, options.event.clientY - options.from.y)
}

function isEditable(target: EventTarget | undefined): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || target.localName === 'input' || target.localName === 'textarea'
}

export function activateOnClick(button: HTMLElement, activate: () => void): void {
  const view = button.ownerDocument.defaultView
  if (view === null) return
  makeEventListener(
    view,
    'click',
    (event) => {
      if (event.composedPath().includes(button)) activate()
    },
    {capture: true},
  )
}

export function DraggableLauncher(props: {
  layout: LauncherLayout
  dock: LauncherDock
  drag: LauncherDrag
  spot: Kept<Spot>
  seed: Spot
  magnetic: Kept<boolean>
  open: Accessor<boolean>
  layers: LayerStack
  suppressed: () => '' | undefined
  locked: () => boolean
  togglePanel: () => void
  onRestore: () => void
  tabRef: (element: HTMLButtonElement) => void
  placeRef: (element: HTMLElement) => void
  children: (launcher: {footer: Accessor<boolean>; consumeClick: () => boolean}) => JSX.Element
}): JSX.Element {
  const owned = untrack(() => ({
    layout: props.layout,
    dock: props.dock,
    drag: props.drag,
    spot: props.spot,
    seed: props.seed,
    magnetic: props.magnetic,
    layers: props.layers,
  }))
  const spot = createLauncherSpot({
    layout: owned.layout,
    dock: owned.dock,
    spot: owned.spot,
    seed: owned.seed,
    magnetic: owned.magnetic.value,
    open: () => props.open(),
  })
  const gesture = createLauncherGesture({
    spot,
    dock: owned.dock,
    shared: owned.drag,
    layers: owned.layers,
    onTuck: () => {
      if (props.open()) props.togglePanel()
    },
  })

  const press = (input: {event: PointerEvent; carry: DOMRect | null}): void => {
    const {event, carry} = input
    if (event.button !== 0) return
    if (spot.footer()) {
      startDockPress(event)
      return
    }
    if (spot.docked() || !spot.element()?.isConnected) return
    if (event.target instanceof Element) event.target.setPointerCapture(event.pointerId)
    gesture.beginDrag({event, carry})
  }

  const pressStart: {dock: TriggerCoords | null; tab: TriggerCoords | null} = {dock: null, tab: null}

  const startDockPress = (event: PointerEvent): void => {
    if (event.button !== 0 || !spot.side()) return
    pressStart.dock = {x: event.clientX, y: event.clientY}
  }

  const dragLauncher = (event: PointerEvent): void => {
    gesture.beginDrag({event})
    gesture.drag.moved = true
    spot.element()?.setPointerCapture(event.pointerId)
  }

  const pullOffEdge = (event: PointerEvent): void => {
    const el = spot.element()
    if (!el) return
    spot.setCoords({x: event.clientX - el.offsetWidth / 2, y: event.clientY - el.offsetHeight / 2})
    dragLauncher(event)
  }

  const grabOffset = (options: {point: number; start: number; length: number}): number => {
    const {point, start, length} = options
    return point >= start && point <= start + length ? point - start : length / 2
  }

  const panelBox = (): HTMLElement | undefined => props.dock.parts({launcher: false})[0]?.box

  const onDockPressMove = (event: PointerEvent): void => {
    const from = pressStart.dock
    if (!from) return
    if (travelled({from, event}) <= DOCK_BREAKAWAY) {
      const panel = panelBox()
      if (panel && !prefersReducedMotion())
        panel.style.transform = `translate(${(event.clientX - from.x) * DOCK_PULL_RESISTANCE}px, ${(event.clientY - from.y) * DOCK_PULL_RESISTANCE}px)`
      return
    }
    pressStart.dock = null
    const panel = panelBox()
    const at = spot.side()
    const viewport = {width: viewportWidth(), height: viewportHeight()}
    const docked = props.open() && panel && at ? props.dock.box({at, viewport}) : null
    const bar = spot.footer() ? spot.element()?.getBoundingClientRect() : undefined
    const mascot =
      bar && from.y >= bar.top && from.y <= bar.bottom
        ? spot.element()?.querySelector('[data-conciv-fab]')?.getBoundingClientRect()
        : undefined
    const floating: {panel: Box | null} = {panel: null}
    morph({
      parts: props.dock.parts({launcher: false}),
      change: () => {
        panel?.style.removeProperty('transform')
        spot.setDockedEdge(null)
        const el = spot.element()
        if (!docked || !panel || !el) return
        if (mascot) {
          spot.setCoords({
            x: event.clientX - grabOffset({point: from.x, start: mascot.left, length: mascot.width}),
            y: event.clientY - grabOffset({point: from.y, start: mascot.top, length: mascot.height}),
          })
          return
        }
        const width = panel.offsetWidth
        const fraction = clamp((from.x - docked.left) / docked.width, 0, 1)
        const under = launcherUnder({
          panel: {
            left: event.clientX - fraction * width,
            top: event.clientY - (from.y - docked.top),
            width,
            height: panel.offsetHeight,
          },
          launcher: {width: el.offsetWidth, height: el.offsetHeight},
          viewport,
        })
        spot.setCoords({x: under.launcher.left, y: under.launcher.top})
        floating.panel = under.panel
      },
    })
    if (floating.panel) {
      const {left, top, width, height} = floating.panel
      gesture.beginDrag({event, carry: DOMRect.fromRect({x: left, y: top, width, height})})
      spot.element()?.setPointerCapture(event.pointerId)
      return
    }
    if (mascot && docked) {
      dragLauncher(event)
      return
    }
    pullOffEdge(event)
  }
  const stopDockPress = (): void => {
    if (!pressStart.dock) return
    pressStart.dock = null
    morph({
      parts: props.dock.parts({launcher: false}),
      change: () => panelBox()?.style.removeProperty('transform'),
    })
  }
  makeEventListener(window, 'pointermove', onDockPressMove)
  makeEventListener(window, 'pointerup', stopDockPress)
  makeEventListener(window, 'pointercancel', stopDockPress)

  const onTabPointerDown = (event: PointerEvent): void => {
    if (!spot.docked() || event.button !== 0 || !(event.currentTarget instanceof HTMLElement)) return
    pressStart.tab = {x: event.clientX, y: event.clientY}
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
  }
  const onTabPointerMove = (event: PointerEvent): void => {
    const from = pressStart.tab
    if (!from || travelled({from, event}) <= DRAG_THRESHOLD) return
    pressStart.tab = null
    spot.setDockedEdge(null)
    pullOffEdge(event)
  }
  const onTabPointerUp = (): void => {
    pressStart.tab = null
  }
  const onTabClick = (): void => {
    if (!spot.docked()) return
    if (spot.side()) {
      props.togglePanel()
      return
    }
    spot.setDockedEdge(null)
    spot.persist()
    props.onRestore()
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    const el = spot.element()
    const current = spot.coords()
    if (!el || !current || spot.footer()) return
    const dx = arrowStep({key: event.key, back: 'ArrowLeft', forward: 'ArrowRight'})
    const dy = arrowStep({key: event.key, back: 'ArrowUp', forward: 'ArrowDown'})
    if (dx === 0 && dy === 0) return
    event.preventDefault()
    const edges = spot.bounds(el)
    if (event.shiftKey) {
      const corner = directionCorner({
        dx: dx * NUDGE,
        dy: dy * NUDGE,
        fallback:
          spot.pinnedCorner() ??
          quadrantCorner({
            at: current,
            size: el.getBoundingClientRect(),
            viewport: {width: viewportWidth(), height: viewportHeight()},
          }),
      })
      if (corner) spot.pinTo({corner, el})
      return
    }
    spot.setPinnedCorner(null)
    spot.setCoords({
      x: clamp(current.x + dx * NUDGE, edges.minX, Math.max(edges.minX, edges.maxX)),
      y: clamp(current.y + dy * NUDGE, edges.minY, Math.max(edges.minY, edges.maxY)),
    })
    spot.persist()
  }

  makeEventListener(window, 'keydown', (event: KeyboardEvent) => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.code !== 'KeyM') return
    if (isEditable(event.composedPath()[0])) return
    props.magnetic.set(!props.magnetic.value())
    props.magnetic.save()
  })

  const mountLauncher = (el: HTMLElement): void => {
    spot.setElement(el)
    props.placeRef(el)
    makeEventListener(
      el,
      'click',
      (event) => {
        if (!gesture.consumeClick()) return
        event.preventDefault()
        event.stopPropagation()
      },
      {capture: true},
    )
    const place = (): void => {
      if (!gesture.drag.dragging && gesture.fling.frame === undefined && el.isConnected) spot.placeFromSettings(el)
    }
    onMount(place)
    createEffect(on(owned.spot.stored, place, {defer: true}))
    makeEventListener(window, 'resize', place)
    createResizeObserver([el, document.documentElement], place)
    onCleanup(() => props.layout.setLauncher(null))
  }

  owned.drag.mounted.launcher = press
  owned.drag.mounted.dock = startDockPress
  onCleanup(() => {
    if (owned.drag.mounted.launcher === press) owned.drag.mounted.launcher = null
    if (owned.drag.mounted.dock === startDockPress) owned.drag.mounted.dock = null
  })

  const placeStyle = (): JSX.CSSProperties => {
    const at = spot.coords()
    const placed: JSX.CSSProperties = at ? {left: `${at.x}px`, top: `${at.y}px`, right: 'auto', bottom: 'auto'} : {}
    return spot.footer() ? {...placed, ...spot.footerStyle()} : placed
  }

  return (
    <>
      <Show when={spot.shownEdge()}>
        {(edge) => (
          <TooltipIconButton
            tooltip={props.locked() ? LOCKED_LABEL : 'Show conciv launcher'}
            variant="solid"
            side={EDGE_TOOLTIP_SIDE[edge()]}
            class={`${EDGE_TAB} ${EDGE_TAB_AT[edge()]} ${edgeTabState({live: spot.docked(), onSide: spot.side() === edge()})}`}
            style={spot.edgeTabStyle(edge())}
            aria-hidden={!spot.docked() || props.suppressed() !== undefined ? true : undefined}
            aria-haspopup={props.locked() ? 'dialog' : undefined}
            tabIndex={spot.docked() ? undefined : -1}
            data-conciv-fab
            data-conciv-suppressed={props.suppressed()}
            inert={props.suppressed() !== undefined}
            ref={(element: HTMLButtonElement) => {
              props.tabRef(element)
              activateOnClick(element, onTabClick)
              onMount(() => props.dock.arrive(element))
            }}
            onPointerDown={onTabPointerDown}
            onPointerMove={onTabPointerMove}
            onPointerUp={onTabPointerUp}
            onPointerCancel={onTabPointerUp}
          >
            <span class={props.locked() ? EDGE_LOCK_SHOWN : EDGE_LOCK_GONE} aria-hidden="true">
              <span class={EDGE_LOCK_CELL}>
                <span class={EDGE_LOCK_GAP[edge()]}>
                  <span class={EDGE_LOCK_BADGE}>
                    <TriangleAlert class="size-3" />
                  </span>
                </span>
              </span>
            </span>
            <ChevronRight class={EDGE_CHEVRON[edge()]} aria-hidden="true" />
          </TooltipIconButton>
        )}
      </Show>
      <Show when={spot.tucked() === null}>
        <Show when={spot.hotCorner()}>
          {(corner) => <div class={`${MARK} ${HOT_CORNER_AT[corner()]}`} aria-hidden="true" />}
        </Show>
        <Show when={spot.hotSide()}>
          {(at) => (
            <div
              class={`${MARK} ${DOCK_MARK_AT[at()]}`}
              style={dockMarkStyle(props.dock.box({at: at(), viewport: props.layout.viewport()}).width)}
              aria-hidden="true"
            />
          )}
        </Show>
        <div
          ref={(element) => mountLauncher(element)}
          class={`${LAUNCHER_PLACE}${spot.footer() ? ` ${LAUNCHER_FOOT}` : ''}${spot.magneticActive() ? ` ${LAUNCHER_MAGNETIC}` : ''}${spot.hoverEdge() ? ` ${LAUNCHER_PREVIEWING}` : ''}${spot.stowed() ? ` ${LAUNCHER_STOWED}` : ''}`}
          style={placeStyle()}
          data-side={props.layout.side().vertical}
          data-footer={spot.footer() ? '' : undefined}
          onPointerDown={(event) => press({event, carry: null})}
          onKeyDown={onKeyDown}
          onPointerEnter={(event) => props.layout.hold({holds, launcher: event.currentTarget, pointerInside: true})}
          onPointerLeave={(event) => props.layout.hold({holds, launcher: event.currentTarget, pointerInside: false})}
          on:focusin={(event) =>
            props.layout.hold({
              holds,
              launcher: event.currentTarget,
              pointerInside: event.currentTarget.matches(':hover'),
            })
          }
          on:focusout={(event) =>
            props.layout.hold({
              holds,
              launcher: event.currentTarget,
              pointerInside: event.currentTarget.matches(':hover'),
            })
          }
        >
          {props.children({footer: spot.footer, consumeClick: gesture.consumeClick})}
        </div>
      </Show>
    </>
  )
}
