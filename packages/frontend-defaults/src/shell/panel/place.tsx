import {For, Match, Show, Switch, type Accessor, type JSX} from 'solid-js'
import {FloatingPanel} from '@conciv/ui-kit-system'
import type {LauncherDrag} from '../launcher/drag.js'
import type {LauncherLayout} from '../launcher/layout.js'
import type {DockSide} from '../launcher/spot.js'
import type {DockHost, MorphRefs} from './dock.js'
import {GUTTER, panelMin, type Axis, type PanelSize, type Placed} from './size.js'

const NO_DRAG = 'button, a, input, textarea, [role=button], [data-no-drag], [data-part=content], [data-part=positioner]'

const PANEL_BASE =
  'fixed flex flex-col text-chat-text font-normal text-chat-body leading-chat font-chat overflow-hidden container-size'
const PANEL_CARD = 'bg-chat-bg border border-chat-line rounded-chat-lg shadow-chat-lg'
const PANEL_DOCKED: Record<DockSide, string> = {
  left: 'bg-chat-bg border-e border-chat-line shadow-chat-lg rounded-none',
  right: 'bg-chat-bg border-s border-chat-line shadow-chat-lg rounded-none',
}
const PANEL_FILL = 'bg-chat-bg inset-0 w-full h-full rounded-none pad-safe'
const PANEL_SHEET = 'bg-chat-bg border-t border-chat-line shadow-chat-lg rounded-t-chat-lg rounded-b-none pad-safe'
const PANEL_OPEN =
  'pointer-events-auto visible trans-pop-in opacity-100 transform-none starting:opacity-0 starting:transform-pop-from'
const PANEL_CLOSING = 'pointer-events-none invisible trans-pop-out opacity-0 transform-pop-from'
const DOCKED_OPEN: Record<DockSide, string> = {
  left: 'pointer-events-auto visible trans-pop-in motion-reduce:transition-none transform-none starting:transform-out-left',
  right:
    'pointer-events-auto visible trans-pop-in motion-reduce:transition-none transform-none starting:transform-out-right',
}
const DOCKED_CLOSING: Record<DockSide, string> = {
  left: 'pointer-events-none invisible trans-pop-out motion-reduce:transition-none transform-out-left',
  right: 'pointer-events-none invisible trans-pop-out motion-reduce:transition-none transform-out-right',
}

const PANEL_TICK_TOP = 'absolute inset-inline-0 top-0 h-1.25 pointer-events-none bg-perforation-x'
const PANEL_TICK_LEFT = 'absolute inset-block-0 left-0 w-1 -z-1 pointer-events-none bg-perforation-y'
const RESIZE = '!z-3 focus-visible:outline-none focus-visible:bg-chat-accent-20 focus-visible:ring-inset-accent'
const DOCK_HANDLE =
  'absolute inset-y-0 z-3 w-1.5 cursor-ew-resize trans-color-bg hover:bg-chat-accent focus-visible:outline-none focus-visible:bg-chat-accent'
const DOCK_HANDLE_AT: Record<DockSide, string> = {left: 'right-0', right: 'left-0'}
const SHEET_GRABBER =
  'absolute top-0 inset-x-0 z-3 h-4 grid place-items-center cursor-ns-resize select-none touch-none focus-visible:outline-none focus-visible:bg-chat-accent-20'
export const SHEET_GRABBER_BAR = 'w-10 h-1 rounded-chat-pill bg-chat-line'

export type PanelLook = 'fill' | 'sheet' | 'float'

export type PanelPlace = {
  layout: LauncherLayout
  dock: DockHost
  size: PanelSize
  refs: MorphRefs
  movable: Accessor<boolean>
  dragFromHeader: (event: PointerEvent) => void
  reset: () => void
}

export function createPanelPlace(options: {
  layout: LauncherLayout
  dock: DockHost
  drag: LauncherDrag
  size: PanelSize
  refs: MorphRefs
  movable: Accessor<boolean>
  reset: () => void
}): PanelPlace {
  const {dock, drag, refs} = options
  const dragFromHeader = (event: PointerEvent): void => {
    if (!options.movable() || event.button !== 0) return
    const target = event.target
    if (!(target instanceof Element) || target.closest(NO_DRAG)) return
    event.preventDefault()
    if (dock.dockedAt()) {
      drag.dragFromDock(event)
      return
    }
    const panel = refs.place
    if (panel) drag.dragLauncherFrom({event, panel: panel.getBoundingClientRect()})
  }
  return {
    layout: options.layout,
    dock,
    size: options.size,
    refs,
    movable: options.movable,
    dragFromHeader,
    reset: options.reset,
  }
}

function readOrigin(placed: Placed): string {
  return `${placed.vertical === 'above' ? 'bottom' : 'top'} ${placed.horizontal}`
}

function lookClass(options: {look: PanelLook; docked: DockSide | null}): string {
  if (options.look === 'fill') return PANEL_FILL
  if (options.look === 'sheet') return PANEL_SHEET
  return options.docked ? PANEL_DOCKED[options.docked] : PANEL_CARD
}

function motionClass(options: {look: PanelLook; open: boolean; docked: DockSide | null}): string {
  const {look, open, docked} = options
  if (look === 'float' && docked) return open ? DOCKED_OPEN[docked] : DOCKED_CLOSING[docked]
  return open ? PANEL_OPEN : PANEL_CLOSING
}

export function panelClass(options: {look: PanelLook; open: boolean; docked: DockSide | null}): string {
  return `${PANEL_BASE} ${lookClass(options)} ${motionClass(options)}`
}

function panelResizing(place: PanelPlace): boolean {
  return place.size.sheetResizing() || place.dock.resizing() || place.size.api().resizing
}

function placeStyle(options: {place: PanelPlace; look: PanelLook}): JSX.CSSProperties | undefined {
  const {place, look} = options
  if (look === 'fill') return undefined
  const foot = place.layout.launcher()?.height ?? 0
  if (look === 'sheet')
    return {
      left: '0',
      right: '0',
      bottom: '0',
      width: '100%',
      height: `${place.size.sheetPx()}px`,
      'padding-bottom': `${foot + GUTTER}px`,
      'transform-origin': 'bottom center',
    }
  const at = place.dock.dockedAt()
  if (at) return place.dock.style({at, foot})
  const placed = place.size.placed()
  return {
    left: `${placed.left}px`,
    top: `${placed.top}px`,
    width: `${placed.width}px`,
    height: `${placed.height}px`,
    'transform-origin': readOrigin(placed),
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
    onPointerDown: (event) => size.startHeightPress(event),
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
        <Match when={props.place.dock.dockedAt()}>
          {(at) => (
            <div
              class={`${DOCK_HANDLE} ${DOCK_HANDLE_AT[at()]}`}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize chat width"
              aria-valuemin={Math.round(props.place.dock.minWidth())}
              aria-valuenow={Math.round(props.place.dock.width())}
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
