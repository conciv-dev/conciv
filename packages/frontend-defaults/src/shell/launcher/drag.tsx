import {Show, untrack, type Accessor, type JSX} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {Tooltip} from '@conciv/ui-kit-system'
import type {DockHost} from '../panel/dock.js'
import type {Boxes, PartBox} from './boxes.js'
import {
  EDGE_TAB_BUTTON,
  EDGE_TAB_RING,
  EdgeTabFace,
  edgeTabName,
  edgeTabSlides,
  type EdgeLabelGrowth,
  type EdgeTabState,
} from './edge-tab.js'
import {isSideEdge, type TriggerCorner, type TriggerEdge} from './geometry.js'
import type {Box, LauncherLayout, Size} from './layout.js'
import type {PlaceApi} from './place/place.types.js'
import {bandFilter, type Band} from '../panel/band.js'

function holds(active: Element): boolean {
  return active.closest('[data-holds]') !== null
}

const LAUNCHER_PLACE = 'fixed flex w-max pointer-events-auto touch-none select-none rounded-chat-pill'
const LAUNCHER_FOOT = '!rounded-none border border-chat-line bg-chat-panel cursor-grab active:cursor-grabbing'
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

function placeStyle(options: PartBox & {foot: boolean; bent: boolean}): JSX.CSSProperties {
  const {box, foot, bent} = options
  const at = {left: `${box.left}px`, top: `${box.top}px`}
  if (!foot) return at
  return {...at, width: `${box.width}px`, height: `${box.height}px`, ...(bent ? {filter: bandFilter('foot')} : {})}
}

function markStyle(options: {edge: TriggerEdge; size: number}): JSX.CSSProperties {
  return isSideEdge(options.edge) ? {width: `${options.size}px`} : {height: `${options.size}px`}
}

function labelGrowth(options: {edge: TriggerEdge; box: Box; viewport: Size}): EdgeLabelGrowth {
  const {edge, box, viewport} = options
  if (isSideEdge(edge)) return edge === 'left' ? 'right' : 'left'
  return box.left + box.width / 2 < viewport.width / 2 ? 'right' : 'left'
}

export function activateOnClick(button: HTMLElement, activate: () => void): void {
  makeEventListener(
    button.ownerDocument,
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
  band: Band
  dock: DockHost
  magnetic: Accessor<boolean>
  layout: LauncherLayout
  suppressed: () => '' | undefined
  locked: () => boolean
  working: () => boolean
  waiting: () => number
  tabRef: (element: HTMLButtonElement) => void
  children: (launcher: {footer: Accessor<boolean>}) => JSX.Element
}): JSX.Element {
  const footer = (): boolean => props.boxes().launcher.foot
  const tabState = (): EdgeTabState => ({locked: props.locked(), working: props.working(), waiting: props.waiting()})
  const tabId = untrack(() => props.api().getTabProps().id)

  return (
    <div {...props.api().getRootProps()} class="contents">
      <Show when={props.boxes().tab}>
        {(tab) => (
          <Tooltip.Root
            ids={{trigger: tabId}}
            disabled={edgeTabSlides(tabState())}
            positioning={{strategy: 'fixed', placement: EDGE_TOOLTIP_SIDE[tab().edge], gutter: 6}}
          >
            <Tooltip.Trigger
              {...props.api().getTabProps()}
              class={`${EDGE_TAB_BUTTON} ${edgeTabSlides(tabState()) ? EDGE_TAB_RING.onLabel : EDGE_TAB_RING.own} ${EDGE_TAB} ${EDGE_TAB_AT[tab().edge]} ${tab().shown ? EDGE_TAB_LIVE : EDGE_TAB_HIDDEN}`}
              style={{left: `${tab().box.left}px`, top: `${tab().box.top}px`}}
              aria-label={edgeTabName(tabState())}
              aria-hidden={!tab().shown || props.suppressed() !== undefined ? true : undefined}
              aria-haspopup={props.locked() ? 'dialog' : undefined}
              tabIndex={tab().shown ? undefined : -1}
              data-conciv-fab
              data-conciv-suppressed={props.suppressed()}
              inert={props.suppressed() !== undefined}
              ref={props.tabRef}
            >
              <EdgeTabFace
                edge={tab().edge}
                grows={labelGrowth({edge: tab().edge, box: tab().box, viewport: props.layout.viewport()})}
                state={tabState()}
              />
            </Tooltip.Trigger>
            <Tooltip.Positioner>
              <Tooltip.Content>{edgeTabName(tabState())}</Tooltip.Content>
            </Tooltip.Positioner>
          </Tooltip.Root>
        )}
      </Show>
      <Show when={props.api().hotCorner}>
        {(corner) => <div {...props.api().getMarkProps()} class={`${MARK} ${HOT_CORNER_AT[corner()]}`} />}
      </Show>
      <Show when={props.api().hotEdge}>
        {(edge) => (
          <div
            {...props.api().getMarkProps()}
            class={`${MARK} ${DOCK_MARK_AT[edge()]}`}
            style={markStyle({edge: edge(), size: props.dock.size(edge())})}
          />
        )}
      </Show>
      <div
        {...props.api().getLauncherProps()}
        data-foot={footer() ? '' : undefined}
        class={`${LAUNCHER_PLACE}${footer() ? ` ${LAUNCHER_FOOT}` : ''}${props.magnetic() ? ` ${LAUNCHER_MAGNETIC}` : ''}${props.boxes().launcher.shown ? '' : ` ${LAUNCHER_HIDDEN}`}`}
        style={placeStyle({...props.boxes().launcher, bent: props.band.shown(props.dock.drawer()) !== null})}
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
        {props.children({footer})}
      </div>
    </div>
  )
}
