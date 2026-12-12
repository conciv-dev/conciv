import {For, onCleanup, onMount, Show, type Accessor, type JSX, type ParentProps} from 'solid-js'
import {disableTextSelection} from '@zag-js/dom-query'
import {FloatingPanel} from '@conciv/ui-kit-system'
import {remToPx, type LauncherLayout} from '../launcher/layout.js'
import type {TriggerEdge} from '../launcher/geometry.js'
import type {DockHost} from './dock.js'
import {GUTTER, footPad, type Boxes} from '../launcher/boxes.js'
import type {Side} from '../launcher/place.js'
import type {PlaceApi} from '../launcher/place/place.types.js'
import type {Axis, PanelSize} from './size.js'
import {BandFilter, bandFilter, type Band} from './band.js'
import {shadowReach} from './bend.js'

const PANEL_BASE = 'fixed flex flex-col color-base font-normal text-base leading-chat font-sans [container-type:size]'
const PANEL_CARD = 'bg-secondary border border-base rounded-xl shadow-lg'
const PANEL_DOCKED: Record<TriggerEdge, string> = {
  left: 'bg-secondary border-e border-base shadow-lg rounded-none',
  right: 'bg-secondary border-s border-base shadow-lg rounded-none',
  top: 'bg-secondary border-b border-base shadow-lg rounded-none',
  bottom: 'bg-secondary border-t border-base shadow-lg rounded-none',
}
const SAFE_AREA_PADDING =
  '[padding:env(safe-area-inset-top)_env(safe-area-inset-right)_env(safe-area-inset-bottom)_env(safe-area-inset-left)]'
const PANEL_FILL = `bg-secondary inset-0 w-full h-full rounded-none ${SAFE_AREA_PADDING}`
const PANEL_SHEET = `bg-secondary border-t border-base shadow-lg rounded-t-xl rounded-b-none ${SAFE_AREA_PADDING}`
const PANEL_OPEN =
  'pointer-events-auto visible [transition:opacity_200ms_var(--ease-out),transform_240ms_var(--ease-expo),visibility_0s] opacity-100 transform-none starting:opacity-0'
const PANEL_CLOSING =
  'pointer-events-none invisible [transition:opacity_200ms_var(--ease-out),transform_240ms_var(--ease-expo),visibility_0s_linear_240ms] opacity-0 [transform:translateY(8px)_scale(0.98)]'
const PANEL_DOCKED_OPEN = 'pointer-events-auto visible'
const PANEL_DOCKED_CLOSED = 'pointer-events-none invisible'

const RULER_LIT_FILL =
  '[[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=n]:is(:hover,:focus-visible,:active))_&[data-axis=n],[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=s]:is(:hover,:focus-visible,:active))_&[data-axis=s],[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=e]:is(:hover,:focus-visible,:active))_&[data-axis=e],[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=w]:is(:hover,:focus-visible,:active))_&[data-axis=w]]:bg-current'
const RULER_X_LIT =
  '[[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=n]:is(:hover,:focus-visible,:active))_&[data-axis=n],[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=s]:is(:hover,:focus-visible,:active))_&[data-axis=s],[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=e]:is(:hover,:focus-visible,:active))_&[data-axis=e],[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=w]:is(:hover,:focus-visible,:active))_&[data-axis=w]]:h-2.5'
const RULER_Y_LIT =
  '[[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=n]:is(:hover,:focus-visible,:active))_&[data-axis=n],[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=s]:is(:hover,:focus-visible,:active))_&[data-axis=s],[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=e]:is(:hover,:focus-visible,:active))_&[data-axis=e],[data-conciv-panel]:has([data-part=resize-trigger][data-axis*=w]:is(:hover,:focus-visible,:active))_&[data-axis=w]]:w-2.5'
const RULER = `absolute pointer-events-none bg-active color-base ${RULER_LIT_FILL} [transition:width_200ms_var(--ease-out),height_200ms_var(--ease-out),background-color_200ms_var(--ease-out)] motion-reduce:[transition:none]`
const PERFORATION_X =
  '[mask-image:repeating-linear-gradient(90deg,#000_0_1px,transparent_1px_60px),repeating-linear-gradient(90deg,#000_0_1px,transparent_1px_12px)] [mask-size:100%_100%,100%_50%] [mask-repeat:no-repeat] [mask-position:0_0] [&[data-axis=s]]:[mask-position:0_0,0_100%]'
const PERFORATION_Y =
  '[mask-image:repeating-linear-gradient(180deg,#000_0_1px,transparent_1px_60px),repeating-linear-gradient(180deg,#000_0_1px,transparent_1px_12px)] [mask-size:100%_100%,50%_100%] [mask-repeat:no-repeat] [mask-position:0_0] [&[data-axis=e]]:[mask-position:0_0,100%_0]'
const RULER_X = `inset-inline-0 h-1.25 ${PERFORATION_X} ${RULER_X_LIT}`
const RULER_Y = `inset-block-0 w-1 -z-1 ${PERFORATION_Y} ${RULER_Y_LIT}`
const RULER_AT: Record<RulerAxis, string> = {
  n: `top-0 ${RULER_X}`,
  s: `bottom-0 ${RULER_X}`,
  w: `left-0 ${RULER_Y}`,
  e: `right-0 ${RULER_Y}`,
}
const RESIZE = 'focus-visible:outline-none'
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
const SHEET_GRABBER_BAR = 'w-10 h-1 rounded-pill bg-active'

export type PanelLook = 'fill' | 'sheet' | 'float'
type RulerAxis = 'n' | 's' | 'e' | 'w'

export type PanelPlace = {
  layout: LauncherLayout
  dock: DockHost
  size: PanelSize
  api: Accessor<PlaceApi>
  boxes: Accessor<Boxes>
  band: Band
  morphing: Accessor<boolean>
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
  const {frame, side} = panel
  const edge = place.dock.drawer()
  return {
    left: `${frame.left}px`,
    top: `${frame.top}px`,
    width: `${frame.width}px`,
    height: `${frame.height}px`,
    ...(edge ? {'padding-bottom': `${footPad({edge, rem: remToPx(1)})}px`} : {'transform-origin': readOrigin(side)}),
    ...(place.band.shown(edge) ? {filter: bandFilter('panel')} : {}),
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
  return look === 'float' ? place.size.offered().filter(isRulerAxis) : []
}

export function PanelBend(props: {place: PanelPlace; panel: () => HTMLElement | undefined}): JSX.Element {
  const boxes = () => props.place.boxes()
  return (
    <Show when={props.place.band.shown(props.place.dock.drawer())}>
      {(bend) => {
        const panel = props.panel()
        const shadow = panel ? shadowReach(getComputedStyle(panel).boxShadow) : 0
        const depth = () => Math.abs(bend().depth)
        return (
          <>
            <BandFilter
              part="panel"
              bend={bend()}
              box={boxes().panel.box}
              drawer={boxes().panel.box}
              reach={depth() + shadow}
            />
            <Show when={boxes().launcher.foot}>
              <BandFilter
                part="foot"
                bend={bend()}
                box={boxes().launcher.box}
                drawer={boxes().panel.box}
                reach={depth()}
              />
            </Show>
          </>
        )
      }}
    </Show>
  )
}

export function PanelClip(props: ParentProps<{rulers: RulerAxis[]}>): JSX.Element {
  return (
    <div class="relative isolate flex flex-col flex-1 min-h-0 min-w-0 overflow-clip rounded-inherit">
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
  close,
}: {
  axis: Axis
  size: PanelSize
  sheet: boolean
  drawer: boolean
  close: () => void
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
    onDblClick: sheet ? size.resetSheet : drawer ? close : size.resetSize,
  }
}

function startsNoNativeDrag(event: PointerEvent): void {
  event.preventDefault()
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
  close: () => void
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
              onPointerDown={startsNoNativeDrag}
              class={`${RESIZE} ${RESIZE_AT[axis]}${props.open ? ' pointer-events-auto' : ''}${sheet() ? ` ${SHEET_GRABBER}` : ''}`}
              {...handleProps({
                axis,
                size: props.place.size,
                sheet: sheet(),
                drawer: props.place.dock.drawer() !== null,
                close: props.close,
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
