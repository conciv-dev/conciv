import type {PartBox} from './boxes.js'
import type {Box, Size} from './layout.js'
import {bandFilter} from '../panel/band.js'
import {usePlacement} from '../placement.js'
import {cn, Tooltip} from '@conciv/ui-kit-system'
import {type Accessor, type JSX, Show, untrack} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {besideLauncher, isSideEdge, quadrantCorner, type TriggerCorner, type TriggerEdge} from './geometry.js'
import {
  EDGE_TAB_BUTTON,
  EDGE_TAB_RING,
  type EdgeLabelGrowth,
  EdgeTabFace,
  edgeTabName,
  edgeTabSlides,
  type EdgeTabState,
} from './edge-tab.js'

function holds(active: Element): boolean {
  return active.closest('[data-holds]') !== null
}

const LAUNCHER_PLACE = 'fixed flex w-max pointer-events-auto touch-none select-none rounded-pill'
const LAUNCHER_FOOT = 'rounded-none border border-base bg-base cursor-grab active:cursor-grabbing'
const LAUNCHER_MAGNETIC = 'ring-2 ring-primary-edge'
const LAUNCHER_HIDDEN = 'invisible'
const MARK =
  'fixed pointer-events-none z-drag border-primary bg-primary opacity-32 transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none'
const HOT_CORNER_AT: Record<TriggerCorner, string> = {
  'top-left': 'size-24 top-0 left-0 rounded-br-full border-b-2 border-r-2',
  'top-right': 'size-24 top-0 right-0 rounded-bl-full border-b-2 border-l-2',
  'bottom-left': 'size-24 bottom-0 left-0 rounded-tr-full border-t-2 border-r-2',
  'bottom-right': 'size-24 bottom-0 right-0 rounded-tl-full border-t-2 border-l-2',
}
const DOCK_MARK_AT: Record<TriggerEdge, string> = {
  left: 'inset-y-0 left-0 border-r-2',
  right: 'inset-y-0 right-0 border-l-2',
  top: 'inset-x-0 top-0 border-b-2',
  bottom: 'inset-x-0 bottom-0 border-t-2',
}
const EDGE_TAB = 'fixed z-drag shadow-lg touch-none select-none before:content-empty before:absolute'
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
  suppressed: () => '' | undefined
  locked: () => boolean
  working: () => boolean
  waiting: () => number
  children: (launcher: {footer: Accessor<boolean>}) => JSX.Element
}): JSX.Element {
  const placement = usePlacement()
  const footer = (): boolean => placement.boxes().launcher.foot
  const tabState = (): EdgeTabState => ({locked: props.locked(), working: props.working(), waiting: props.waiting()})
  const tabId = untrack(() => placement.api().getTabProps().id)
  const panelAt = (): 'beside' | 'stacked' | undefined => {
    const {launcher, panel} = placement.boxes()
    if (!panel.shown) return undefined
    return besideLauncher({launcher: launcher.box, panel: panel.box}) ? 'beside' : 'stacked'
  }

  return (
    <div
      {...placement.api().getRootProps()}
      data-quadrant={quadrantCorner({
        at: {x: placement.boxes().launcher.box.left, y: placement.boxes().launcher.box.top},
        size: placement.boxes().launcher.box,
        viewport: placement.layout.viewport(),
      })}
      data-label-grows={placement.boxes().launcher.labelLeft ? 'left' : 'right'}
      data-panel-side={
        placement.boxes().panel.shown
          ? `${placement.boxes().panel.side.vertical}-${placement.boxes().panel.side.horizontal}`
          : undefined
      }
      data-panel-at={panelAt()}
      data-launcher-at={footer() ? 'foot' : 'spot'}
      data-morphing={placement.morphing() ? '' : undefined}
      class="contents"
    >
      <Show when={placement.api().hotCorner}>
        {(corner) => <div {...placement.api().getMarkProps()} class={`${MARK} ${HOT_CORNER_AT[corner()]}`} />}
      </Show>
      <Show when={placement.api().hotEdge}>
        {(edge) => (
          <div
            {...placement.api().getMarkProps()}
            class={`${MARK} ${DOCK_MARK_AT[edge()]}`}
            style={markStyle({edge: edge(), size: placement.dock.size(edge())})}
          />
        )}
      </Show>
      <Show when={placement.boxes().tab}>
        {(tab) => (
          <Tooltip.Root
            ids={{trigger: tabId}}
            disabled={edgeTabSlides(tabState())}
            positioning={{strategy: 'fixed', placement: EDGE_TOOLTIP_SIDE[tab().edge], gutter: 6}}
          >
            <Tooltip.Trigger
              {...placement.api().getTabProps()}
              class={`${EDGE_TAB_BUTTON} ${edgeTabSlides(tabState()) ? EDGE_TAB_RING.onLabel : EDGE_TAB_RING.own} ${EDGE_TAB} ${EDGE_TAB_AT[tab().edge]} ${tab().shown ? EDGE_TAB_LIVE : EDGE_TAB_HIDDEN}`}
              style={{left: `${tab().box.left}px`, top: `${tab().box.top}px`}}
              aria-label={edgeTabName(tabState())}
              aria-hidden={!tab().shown || props.suppressed() !== undefined ? true : undefined}
              aria-haspopup={props.locked() ? 'dialog' : undefined}
              tabIndex={tab().shown ? undefined : -1}
              data-conciv-fab
              data-conciv-suppressed={props.suppressed()}
              inert={props.suppressed() !== undefined}
            >
              <EdgeTabFace
                edge={tab().edge}
                grows={labelGrowth({edge: tab().edge, box: tab().box, viewport: placement.layout.viewport()})}
                state={tabState()}
              />
            </Tooltip.Trigger>
            <Tooltip.Content>{edgeTabName(tabState())}</Tooltip.Content>
          </Tooltip.Root>
        )}
      </Show>
      <div
        {...placement.api().getLauncherProps()}
        data-foot={footer() ? '' : undefined}
        class={cn(
          LAUNCHER_PLACE,
          footer() && LAUNCHER_FOOT,
          placement.magnetic() && LAUNCHER_MAGNETIC,
          !placement.boxes().launcher.shown && LAUNCHER_HIDDEN,
        )}
        style={placeStyle({
          ...placement.boxes().launcher,
          bent: placement.band.shown(placement.dock.drawer()) !== null,
        })}
        onPointerEnter={(event) => placement.layout.hold({holds, launcher: event.currentTarget, pointerInside: true})}
        onPointerLeave={(event) => placement.layout.hold({holds, launcher: event.currentTarget, pointerInside: false})}
        on:focusin={(event) =>
          placement.layout.hold({
            holds,
            launcher: event.currentTarget,
            pointerInside: event.currentTarget.matches(':hover'),
          })
        }
        on:focusout={(event) =>
          placement.layout.hold({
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
