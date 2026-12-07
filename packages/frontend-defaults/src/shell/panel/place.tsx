import {For, Match, Show, Switch, type Accessor, type JSX} from 'solid-js'
import {FloatingPanel} from '@conciv/ui-kit-system'
import {remToPx, type LauncherLayout} from '../launcher/layout.js'
import {isSideEdge, type TriggerEdge} from '../launcher/geometry.js'
import type {DockHost, MorphRefs} from './dock.js'
import {GUTTER, footPad, type Boxes} from '../launcher/boxes.js'
import type {Side} from '../launcher/place.js'
import type {PlaceApi} from '../launcher/place/place.types.js'
import {panelMin, type Axis, type PanelSize} from './size.js'

const NO_DRAG = 'button, a, input, textarea, [role=button], [data-no-drag], [data-part=content], [data-part=positioner]'

const PANEL_BASE =
  'fixed flex flex-col text-chat-text font-normal text-chat-body leading-chat font-chat overflow-hidden container-size'
const PANEL_CARD = 'bg-chat-bg border border-chat-line rounded-chat-lg shadow-chat-lg'
const PANEL_DOCKED: Record<TriggerEdge, string> = {
  left: 'bg-chat-bg border-e border-chat-line shadow-chat-lg rounded-none',
  right: 'bg-chat-bg border-s border-chat-line shadow-chat-lg rounded-none',
  top: 'bg-chat-bg border-b border-chat-line shadow-chat-lg rounded-none',
  bottom: 'bg-chat-bg border-t border-chat-line shadow-chat-lg rounded-none',
}
const PANEL_FILL = 'bg-chat-bg inset-0 w-full h-full rounded-none pad-safe'
const PANEL_SHEET = 'bg-chat-bg border-t border-chat-line shadow-chat-lg rounded-t-chat-lg rounded-b-none pad-safe'
const PANEL_OPEN =
  'pointer-events-auto visible trans-pop-in opacity-100 transform-none starting:opacity-0 starting:transform-pop-from'
const PANEL_CLOSING = 'pointer-events-none invisible trans-pop-out opacity-0 transform-pop-from'
const PANEL_DOCKED_OPEN = 'pointer-events-auto visible'
const PANEL_DOCKED_CLOSED = 'pointer-events-none invisible'

const PANEL_TICK_TOP = 'absolute inset-inline-0 top-0 h-1.25 pointer-events-none bg-perforation-x'
const PANEL_TICK_LEFT = 'absolute inset-block-0 left-0 w-1 -z-1 pointer-events-none bg-perforation-y'
const RESIZE = '!z-3 focus-visible:outline-none focus-visible:bg-chat-accent-20 focus-visible:ring-inset-accent'
const DOCK_HANDLE =
  'absolute z-3 trans-color-bg hover:bg-chat-accent focus-visible:outline-none focus-visible:bg-chat-accent'
const DOCK_HANDLE_AT: Record<TriggerEdge, string> = {
  left: 'inset-y-0 right-0 w-1.5 cursor-ew-resize',
  right: 'inset-y-0 left-0 w-1.5 cursor-ew-resize',
  top: 'inset-x-0 bottom-0 h-1.5 cursor-ns-resize',
  bottom: 'inset-x-0 top-0 h-1.5 cursor-ns-resize',
}
const SHEET_GRABBER =
  'absolute top-0 inset-x-0 z-3 h-4 grid place-items-center cursor-ns-resize select-none touch-none focus-visible:outline-none focus-visible:bg-chat-accent-20'
export const SHEET_GRABBER_BAR = 'w-10 h-1 rounded-chat-pill bg-chat-line'

export type PanelLook = 'fill' | 'sheet' | 'float'

export type PanelPlace = {
  layout: LauncherLayout
  dock: DockHost
  size: PanelSize
  refs: MorphRefs
  api: Accessor<PlaceApi>
  boxes: Accessor<Boxes>
  positionable: Accessor<boolean>
  movable: Accessor<boolean>
  dragFromHeader: (event: PointerEvent) => void
  reset: () => void
}

export function createPanelPlace(options: Omit<PanelPlace, 'dragFromHeader'>): PanelPlace {
  const dragFromHeader = (event: PointerEvent): void => {
    if (!options.movable() || event.button !== 0) return
    const target = event.target
    if (!(target instanceof Element) || target.closest(NO_DRAG)) return
    event.preventDefault()
    const {panel} = options.boxes()
    options.api().send({
      type: 'press',
      on: 'header',
      x: event.clientX,
      y: event.clientY,
      t: event.timeStamp,
      pointer: event.pointerId,
      shift: event.shiftKey,
      carry: options.dock.drawer() ? null : {side: panel.side, height: panel.box.height},
    })
  }
  return {...options, dragFromHeader}
}

function readOrigin(side: Side): string {
  return `${side.vertical === 'above' ? 'bottom' : 'top'} ${side.horizontal}`
}

function lookClass(options: {look: PanelLook; docked: TriggerEdge | null}): string {
  if (options.look === 'fill') return PANEL_FILL
  if (options.look === 'sheet') return PANEL_SHEET
  return options.docked ? PANEL_DOCKED[options.docked] : PANEL_CARD
}

function shownClass(options: {look: PanelLook; open: boolean; docked: TriggerEdge | null}): string {
  if (options.look === 'float' && options.docked) return options.open ? PANEL_DOCKED_OPEN : PANEL_DOCKED_CLOSED
  return options.open ? PANEL_OPEN : PANEL_CLOSING
}

export function panelClass(options: {look: PanelLook; open: boolean; docked: TriggerEdge | null}): string {
  return `${PANEL_BASE} ${lookClass(options)} ${shownClass(options)}`
}

function panelResizing(place: PanelPlace): boolean {
  return place.size.sheetResizing() || place.dock.resizing() || place.size.api().resizing
}

function placeStyle(options: {place: PanelPlace; look: PanelLook}): JSX.CSSProperties | undefined {
  const {place, look} = options
  if (look === 'fill') return undefined
  const {launcher, panel} = place.boxes()
  if (look === 'sheet')
    return {
      left: '0',
      right: '0',
      bottom: '0',
      width: '100%',
      height: `${place.size.sheetPx()}px`,
      'padding-bottom': `${launcher.box.height + GUTTER}px`,
      'transform-origin': 'bottom center',
    }
  const {box, side} = panel
  const edge = place.dock.drawer()
  return {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    ...(launcher.foot && edge
      ? {'padding-bottom': `${footPad({edge, rem: remToPx(1)})}px`}
      : {'transform-origin': readOrigin(side)}),
  }
}

export function panelStyle(options: {place: PanelPlace; look: PanelLook}): JSX.CSSProperties | undefined {
  const style = placeStyle(options)
  return panelResizing(options.place) ? {...style, transition: 'none'} : style
}

type HandleProps = JSX.HTMLAttributes<HTMLDivElement>

function cornerProps(size: PanelSize): HandleProps {
  return {'aria-label': 'Resize chat corner', onDblClick: () => size.resetSize()}
}

function heightProps(size: PanelSize): HandleProps {
  return {
    role: 'separator',
    'aria-orientation': 'horizontal',
    'aria-label': 'Resize chat height',
    get 'aria-valuemin'() {
      return Math.min(panelMin().height, Math.round(size.room().height))
    },
    get 'aria-valuemax'() {
      return Math.round(size.room().height)
    },
    get 'aria-valuenow'() {
      return Math.round(size.placed().height)
    },
    tabIndex: 0,
    onKeyDown: (event) => size.heightKeys(event),
    onKeyUp: (event) => size.sizeKeysUp(event),
    onDblClick: () => size.resetSize(),
  }
}

function widthProps(size: PanelSize): HandleProps {
  return {
    role: 'separator',
    'aria-orientation': 'vertical',
    'aria-label': 'Resize chat width',
    get 'aria-valuemin'() {
      return Math.min(panelMin().width, Math.round(size.room().width))
    },
    get 'aria-valuemax'() {
      return Math.round(size.room().width)
    },
    get 'aria-valuenow'() {
      return Math.round(size.placed().width)
    },
    tabIndex: 0,
    onKeyDown: (event) => size.widthKeys(event),
    onKeyUp: (event) => size.sizeKeysUp(event),
    onDblClick: () => size.resetSize(),
  }
}

function handleProps(options: {axis: Axis; size: PanelSize}): HandleProps {
  if (options.axis === 'n' || options.axis === 's') return heightProps(options.size)
  if (options.axis === 'e' || options.axis === 'w') return widthProps(options.size)
  return cornerProps(options.size)
}

export function PanelHandles(props: {
  place: PanelPlace
  look: PanelLook
  panel: () => HTMLElement | undefined
}): JSX.Element {
  return (
    <>
      <Show when={props.look === 'float'}>
        <div class={PANEL_TICK_TOP} aria-hidden="true" />
        <div class={PANEL_TICK_LEFT} aria-hidden="true" />
      </Show>
      <Switch
        fallback={
          <FloatingPanel.RootProvider value={props.place.size.api}>
            <For each={props.place.size.offered()}>
              {(axis) => (
                <FloatingPanel.ResizeTrigger
                  axis={axis}
                  class={RESIZE}
                  {...handleProps({axis, size: props.place.size})}
                />
              )}
            </For>
          </FloatingPanel.RootProvider>
        }
      >
        <Match when={props.look === 'sheet'}>
          <div
            class={SHEET_GRABBER}
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize chat sheet"
            aria-valuemin={panelMin().height}
            aria-valuemax={Math.round(props.place.layout.viewport().height - GUTTER)}
            aria-valuenow={Math.round(props.place.size.sheetPx())}
            tabIndex={0}
            onPointerDown={(event) => props.place.size.startSheetDrag({panelElement: props.panel(), event})}
            onKeyDown={(event) => props.place.size.sheetKeys(event)}
            onKeyUp={(event) => props.place.size.sheetKeysUp(event)}
            onDblClick={() => props.place.size.resetSheet()}
          >
            <span class={SHEET_GRABBER_BAR} aria-hidden="true" />
          </div>
        </Match>
        <Match when={props.place.dock.drawer()}>
          {(edge) => (
            <div
              class={`${DOCK_HANDLE} ${DOCK_HANDLE_AT[edge()]}`}
              role="separator"
              aria-orientation={isSideEdge(edge()) ? 'vertical' : 'horizontal'}
              aria-label={isSideEdge(edge()) ? 'Resize chat width' : 'Resize chat height'}
              aria-valuemin={Math.round(props.place.dock.minSize())}
              aria-valuenow={Math.round(props.place.dock.size(edge()))}
              tabIndex={0}
              onPointerDown={(event) => props.place.dock.startDrag(event)}
              onKeyDown={(event) => props.place.dock.keys(event)}
              onKeyUp={(event) => props.place.dock.keysUp(event)}
            />
          )}
        </Match>
      </Switch>
    </>
  )
}
