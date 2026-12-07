import {Show, onMount, untrack, type Accessor, type JSX} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {Tooltip} from '@conciv/ui-kit-system'
import type {DockHost} from '../panel/dock.js'
import type {Boxes} from './boxes.js'
import {EDGE_TAB_BUTTON, EDGE_TAB_RING, EdgeTabFace, edgeTabName, edgeTabSlides, type EdgeTabState} from './edge-tab.js'
import {isSideEdge, type TriggerCorner, type TriggerEdge} from './geometry.js'
import type {Box, LauncherLayout} from './layout.js'
import type {Gesture} from './place.js'
import type {PlaceApi} from './place/place.types.js'

function holds(active: Element): boolean {
  return active.closest('[data-holds]') !== null
}

const LAUNCHER_PLACE = 'fixed w-max pointer-events-auto touch-none select-none rounded-chat-pill'
const LAUNCHER_FOOT = 'flex !rounded-none border border-chat-line bg-chat-panel cursor-grab active:cursor-grabbing'
const LAUNCHER_MAGNETIC = 'ring-2 ring-chat-accent'
const LAUNCHER_HIDDEN = 'invisible'
const MARK =
  'fixed pointer-events-none z-2147483646 border-chat-accent bg-chat-accent opacity-32 transition-opacity duration-150 ease-chat starting:opacity-0 motion-reduce:transition-none'
const HOT_CORNER_AT: Record<TriggerCorner, string> = {
  'top-left': 'size-28 top-0 left-0 rounded-br-full border-b-2 border-r-2',
  'top-right': 'size-28 top-0 right-0 rounded-bl-full border-b-2 border-l-2',
  'bottom-left': 'size-28 bottom-0 left-0 rounded-tr-full border-t-2 border-r-2',
  'bottom-right': 'size-28 bottom-0 right-0 rounded-tl-full border-t-2 border-l-2',
}
const DOCK_MARK_AT: Record<TriggerEdge, string> = {
  left: 'inset-y-0 left-0 border-r-2',
  right: 'inset-y-0 right-0 border-l-2',
  top: 'inset-x-0 top-0 border-b-2',
  bottom: 'inset-x-0 bottom-0 border-t-2',
}
const EDGE_TAB = 'fixed z-2147483647 shadow-chat-lg touch-none select-none before:content-empty before:absolute'
const EDGE_TAB_AT: Record<TriggerEdge, string> = {
  left: 'w-4.5 h-11 flex-col rounded-l-none before:inset-y-0 before:left-0 before:w-11',
  right: 'w-4.5 h-11 flex-col rounded-r-none before:inset-y-0 before:right-0 before:w-11',
  top: 'w-11 h-4.5 rounded-t-none before:inset-x-0 before:top-0 before:h-11',
  bottom: 'w-11 h-4.5 rounded-b-none before:inset-x-0 before:bottom-0 before:h-11',
}
const EDGE_TAB_LIVE = 'pointer-events-auto'
const EDGE_TAB_HIDDEN = 'invisible pointer-events-none'
const EDGE_TOOLTIP_SIDE: Record<TriggerEdge, TriggerEdge> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
}

function arrowStep(options: {key: string; back: string; forward: string}): -1 | 0 | 1 {
  if (options.key === options.back) return -1
  if (options.key === options.forward) return 1
  return 0
}

function placeStyle(options: {box: Box; foot: boolean}): JSX.CSSProperties {
  const {box, foot} = options
  const at = {left: `${box.left}px`, top: `${box.top}px`}
  return foot ? {...at, width: `${box.width}px`, height: `${box.height}px`} : at
}

function markStyle(options: {edge: TriggerEdge; size: number}): JSX.CSSProperties {
  return isSideEdge(options.edge) ? {width: `${options.size}px`} : {height: `${options.size}px`}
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
  api: Accessor<PlaceApi>
  boxes: Accessor<Boxes>
  dock: DockHost
  magnetic: Accessor<boolean>
  layout: LauncherLayout
  suppressed: () => '' | undefined
  locked: () => boolean
  working: () => boolean
  waiting: () => number
  tabRef: (element: HTMLButtonElement) => void
  placeRef: (element: HTMLElement) => void
  children: (launcher: {footer: Accessor<boolean>; consumeClick: () => boolean}) => JSX.Element
}): JSX.Element {
  const click = {skip: false}
  const consumeClick = (): boolean => {
    const skipped = click.skip
    click.skip = false
    return skipped
  }
  const footer = (): boolean => props.boxes().launcher.foot
  const gesture = (): Gesture | null => props.api().gesture
  const ours = (event: PointerEvent): boolean => gesture()?.pointer === event.pointerId

  const press = (event: PointerEvent, on: Gesture['on']): void => {
    if (event.button !== 0) return
    props.api().send({
      type: 'press',
      on,
      x: event.clientX,
      y: event.clientY,
      t: event.timeStamp,
      pointer: event.pointerId,
      shift: event.shiftKey,
      carry: null,
    })
  }

  makeEventListener(window, 'pointerdown', () => (click.skip = false), {capture: true})
  makeEventListener(window, 'pointermove', (event: PointerEvent) => {
    if (!ours(event)) return
    props.api().send({type: 'move', x: event.clientX, y: event.clientY, t: event.timeStamp, shift: event.shiftKey})
  })
  makeEventListener(window, 'pointerup', (event: PointerEvent) => {
    if (!ours(event)) return
    click.skip = props.api().phase === 'dragging'
    props.api().send({type: 'release', x: event.clientX, y: event.clientY, t: event.timeStamp, shift: event.shiftKey})
  })
  makeEventListener(window, 'pointercancel', (event: PointerEvent) => {
    if (ours(event)) props.api().send({type: 'cancel'})
  })
  makeEventListener(
    window,
    'keydown',
    (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || props.api().phase === 'idle') return
      event.preventDefault()
      event.stopPropagation()
      props.api().send({type: 'cancel'})
    },
    {capture: true},
  )

  const onKeyDown = (event: KeyboardEvent): void => {
    if (footer()) return
    const dx = arrowStep({key: event.key, back: 'ArrowLeft', forward: 'ArrowRight'})
    const dy = arrowStep({key: event.key, back: 'ArrowUp', forward: 'ArrowDown'})
    if (dx === 0 && dy === 0) return
    event.preventDefault()
    props.api().send({type: event.shiftKey ? 'pin' : 'nudge', dx, dy})
  }

  const mountLauncher = (el: HTMLElement): void => {
    props.placeRef(el)
    makeEventListener(
      el,
      'click',
      (event) => {
        if (!consumeClick()) return
        event.preventDefault()
        event.stopPropagation()
      },
      {capture: true},
    )
  }

  const tabState = (): EdgeTabState => ({locked: props.locked(), working: props.working(), waiting: props.waiting()})
  const tabId = untrack(() => props.api().getTabProps().id)

  return (
    <div {...props.api().getRootProps()} class="contents" role="group" aria-label="conciv launcher">
      <Show when={props.boxes().tab}>
        {(tab) => (
          <Tooltip.Root
            ids={{trigger: tabId}}
            disabled={edgeTabSlides({edge: tab().edge, state: tabState()})}
            positioning={{strategy: 'fixed', placement: EDGE_TOOLTIP_SIDE[tab().edge], gutter: 6}}
          >
            <Tooltip.Trigger
              {...props.api().getTabProps()}
              class={`${EDGE_TAB_BUTTON} ${edgeTabSlides({edge: tab().edge, state: tabState()}) ? EDGE_TAB_RING.onLabel : EDGE_TAB_RING.own} ${EDGE_TAB} ${EDGE_TAB_AT[tab().edge]} ${tab().shown ? EDGE_TAB_LIVE : EDGE_TAB_HIDDEN}`}
              style={{left: `${tab().box.left}px`, top: `${tab().box.top}px`}}
              aria-label={edgeTabName(tabState())}
              aria-hidden={!tab().shown || props.suppressed() !== undefined ? true : undefined}
              aria-haspopup={props.locked() ? 'dialog' : undefined}
              tabIndex={tab().shown ? undefined : -1}
              data-conciv-fab
              data-conciv-suppressed={props.suppressed()}
              inert={props.suppressed() !== undefined}
              ref={(element: HTMLButtonElement) => {
                props.tabRef(element)
                activateOnClick(element, () => {
                  if (!consumeClick()) props.api().send({type: 'tab-click'})
                })
                onMount(() => props.dock.arrive(element))
              }}
              onPointerDown={(event: PointerEvent) => {
                event.preventDefault()
                press(event, 'tab')
              }}
            >
              <EdgeTabFace edge={tab().edge} state={tabState()} />
            </Tooltip.Trigger>
            <Tooltip.Positioner>
              <Tooltip.Content>{edgeTabName(tabState())}</Tooltip.Content>
            </Tooltip.Positioner>
          </Tooltip.Root>
        )}
      </Show>
      <Show when={props.boxes().marks.corner}>
        {(corner) => <div class={`${MARK} ${HOT_CORNER_AT[corner()]}`} aria-hidden="true" />}
      </Show>
      <Show when={props.boxes().marks.edge}>
        {(edge) => (
          <div
            class={`${MARK} ${DOCK_MARK_AT[edge()]}`}
            style={markStyle({edge: edge(), size: props.dock.size(edge())})}
            aria-hidden="true"
          />
        )}
      </Show>
      <div
        {...props.api().getLauncherProps()}
        ref={(element) => mountLauncher(element)}
        class={`${LAUNCHER_PLACE}${footer() ? ` ${LAUNCHER_FOOT}` : ''}${props.magnetic() ? ` ${LAUNCHER_MAGNETIC}` : ''}${props.boxes().launcher.shown ? '' : ` ${LAUNCHER_HIDDEN}`}`}
        style={placeStyle({box: props.boxes().launcher.box, foot: footer()})}
        onPointerDown={(event) => press(event, footer() ? 'foot' : 'launcher')}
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
        {props.children({footer, consumeClick})}
      </div>
    </div>
  )
}
