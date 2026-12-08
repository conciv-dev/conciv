import {For, onCleanup, onMount, Show, type Accessor, type JSX, type ParentProps} from 'solid-js'
import {disableTextSelection} from '@zag-js/dom-query'
import {FloatingPanel} from '@conciv/ui-kit-system'
import {remToPx, type Box, type LauncherLayout} from '../launcher/layout.js'
import type {TriggerEdge} from '../launcher/geometry.js'
import type {DockHost} from './dock.js'
import {GUTTER, footPad, type Boxes} from '../launcher/boxes.js'
import type {Side} from '../launcher/place.js'
import type {PlaceApi} from '../launcher/place/place.types.js'
import type {Axis, PanelSize} from './size.js'
import {bandStyle, bendStyle, type Bend} from './bend.js'

const PANEL_BASE = 'fixed flex flex-col text-chat-text font-normal text-chat-body leading-chat font-chat container-size'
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

const RULER = 'absolute pointer-events-none bg-chat-perforation lit:bg-chat-accent trans-ruler'
const RULER_X = 'inset-inline-0 h-1.25 mask-perforation-x lit:h-2.5'
const RULER_Y = 'inset-block-0 w-1 -z-1 mask-perforation-y lit:w-2.5'
const RULER_AT: Record<RulerAxis, string> = {
  n: `top-0 ${RULER_X}`,
  s: `bottom-0 ${RULER_X}`,
  w: `left-0 ${RULER_Y}`,
  e: `right-0 ${RULER_Y}`,
}
const RESIZE = 'focus-visible:outline-none'
const BENT_BAND = 'absolute inset-0 z-2 pointer-events-none'
const BENT_BORDER = 'bg-chat-line'
const BENT_RULER: Record<TriggerEdge, string> = {
  left: 'bg-chat-perforation mask-perforation-y',
  right: 'bg-chat-perforation mask-perforation-y',
  top: 'bg-chat-perforation mask-perforation-x',
  bottom: 'bg-chat-perforation mask-perforation-x',
}
const BORDER_PX = 1
const RULER_REM: Record<TriggerEdge, number> = {left: 0.25, right: 0.25, top: 0.3125, bottom: 0.3125}
const RESIZE_AT: Record<Axis, string> = {
  n: '!-top-1.5 !h-3',
  s: '!-bottom-1.5 !h-3',
  e: '!-right-1.5 !w-3',
  w: '!-left-1.5 !w-3',
  ne: '!-top-2.5 !-right-2.5 !size-5',
  nw: '!-top-2.5 !-left-2.5 !size-5',
  se: '!-bottom-2.5 !-right-2.5 !size-5',
  sw: '!-bottom-2.5 !-left-2.5 !size-5',
}
const HANDLE_LAYER = 'absolute z-3 pointer-events-none'
const HANDLE_LAYER_CARD = '-inset-px'
const HANDLE_LAYER_SHEET = 'inset-x-0 -top-px bottom-0'
const HANDLE_LAYER_DRAWER: Record<TriggerEdge, string> = {
  left: 'inset-y-0 start-0 -end-px',
  right: 'inset-y-0 -start-px end-0',
  top: 'inset-x-0 top-0 -bottom-px',
  bottom: 'inset-x-0 -top-px bottom-0',
}
const SHEET_GRABBER = 'grid place-items-center select-none'
const SHEET_GRABBER_BAR = 'w-10 h-1 rounded-chat-pill bg-chat-line'

export type PanelLook = 'fill' | 'sheet' | 'float'
type RulerAxis = 'n' | 's' | 'e' | 'w'

export type PanelPlace = {
  layout: LauncherLayout
  dock: DockHost
  size: PanelSize
  api: Accessor<PlaceApi>
  boxes: Accessor<Boxes>
  sheet: Accessor<boolean>
  positionable: Accessor<boolean>
  movable: Accessor<boolean>
  reset: () => void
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
  const {box, side, bend} = panel
  const edge = place.dock.drawer()
  return {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    ...(launcher.foot && edge
      ? {'padding-bottom': `${footPad({edge, rem: remToPx(1)})}px`}
      : {'transform-origin': readOrigin(side)}),
    ...(bend ? bendStyle({bend, box}) : {}),
  }
}

export function panelStyle(options: {place: PanelPlace; look: PanelLook}): JSX.CSSProperties | undefined {
  const style = placeStyle(options)
  return options.place.size.resizing() ? {...style, transition: 'none'} : style
}

function isRulerAxis(axis: Axis): axis is RulerAxis {
  return axis === 'n' || axis === 's' || axis === 'e' || axis === 'w'
}

export function panelRulers(options: {place: PanelPlace; look: PanelLook}): RulerAxis[] {
  const {place, look} = options
  return look === 'float' && !place.boxes().panel.bend ? place.size.offered().filter(isRulerAxis) : []
}

function bandShift(edge: TriggerEdge): {x: number; y: number} {
  return {x: edge === 'right' ? BORDER_PX : 0, y: edge === 'bottom' ? BORDER_PX : 0}
}

function BentEdge(props: {bend: Bend; box: Box}): JSX.Element {
  const rem = remToPx(1)
  const shift = () => bandShift(props.bend.edge)
  const rulerInset = () => BORDER_PX + (props.bend.edge === 'top' ? footPad({edge: 'top', rem}) : 0)
  return (
    <>
      <div
        class={`${BENT_BAND} ${BENT_BORDER}`}
        style={bandStyle({bend: props.bend, box: props.box, shift: shift(), inset: 0, thickness: BORDER_PX})}
        aria-hidden="true"
      />
      <div
        class={`${BENT_BAND} ${BENT_RULER[props.bend.edge]}`}
        style={bandStyle({
          bend: props.bend,
          box: props.box,
          shift: shift(),
          inset: rulerInset(),
          thickness: RULER_REM[props.bend.edge] * rem,
        })}
        aria-hidden="true"
      />
    </>
  )
}

export function PanelBend(props: {place: PanelPlace}): JSX.Element {
  return (
    <Show when={props.place.boxes().panel.bend}>
      {(bend) => <BentEdge bend={bend()} box={props.place.boxes().panel.box} />}
    </Show>
  )
}

export function PanelClip(props: ParentProps<{rulers: RulerAxis[]}>): JSX.Element {
  return (
    <div class="relative isolate flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden rounded-inherit">
      <For each={props.rulers}>
        {(axis) => <div class={`${RULER} ${RULER_AT[axis]}`} data-part="ruler" data-axis={axis} aria-hidden="true" />}
      </For>
      {props.children}
    </div>
  )
}

type HandleProps = JSX.HTMLAttributes<HTMLDivElement>

function handleProps({
  axis,
  size,
  sheet,
  drawer,
}: {
  axis: Axis
  size: PanelSize
  sheet: boolean
  drawer: boolean
}): HandleProps {
  const width = axis === 'e' || axis === 'w'
  if (!width && axis !== 'n' && axis !== 's') return {'aria-label': 'Resize chat corner', onDblClick: size.resetSize}

  const dimension = width ? 'width' : 'height'
  return {
    role: 'separator',
    'aria-orientation': width ? 'vertical' : 'horizontal',
    'aria-label': sheet ? 'Resize chat sheet' : width ? 'Resize chat width' : 'Resize chat height',
    get 'aria-valuemin'() {
      return Math.round(size.min()[dimension])
    },
    get 'aria-valuemax'() {
      return Math.round(size.max()[dimension])
    },
    get 'aria-valuenow'() {
      return Math.round(size.api().size[dimension])
    },
    tabIndex: 0,
    onKeyDown: (event) => size.resizeByKey({axis, event}),
    onDblClick: sheet ? size.resetSheet : drawer ? undefined : size.resetSize,
  }
}

function ResizeSelectionLock(props: {panel: () => HTMLElement | undefined}): undefined {
  onMount(() => {
    const doc = props.panel()?.ownerDocument
    if (doc) onCleanup(disableTextSelection({doc, target: doc.documentElement}))
  })
  return undefined
}

export function PanelHandles(props: {
  place: PanelPlace
  look: PanelLook
  open: boolean
  panel: () => HTMLElement | undefined
}): JSX.Element {
  const sheet = () => props.look === 'sheet'
  const straddle = () => {
    const edge = props.place.dock.drawer()
    if (sheet()) return HANDLE_LAYER_SHEET
    return edge ? HANDLE_LAYER_DRAWER[edge] : HANDLE_LAYER_CARD
  }
  return (
    <div class={`${HANDLE_LAYER} ${straddle()}`}>
      <Show when={props.place.size.resizing()}>
        <ResizeSelectionLock panel={props.panel} />
      </Show>
      <FloatingPanel.RootProvider value={props.place.size.api}>
        <For each={props.place.size.offered()}>
          {(axis) => (
            <FloatingPanel.ResizeTrigger
              axis={axis}
              class={`${RESIZE} ${RESIZE_AT[axis]}${props.open ? ' pointer-events-auto' : ''}${sheet() ? ` ${SHEET_GRABBER}` : ''}`}
              {...handleProps({
                axis,
                size: props.place.size,
                sheet: sheet(),
                drawer: props.place.dock.drawer() !== null,
              })}
            >
              <Show when={sheet()}>
                <span class={SHEET_GRABBER_BAR} aria-hidden="true" />
              </Show>
            </FloatingPanel.ResizeTrigger>
          )}
        </For>
      </FloatingPanel.RootProvider>
    </div>
  )
}
