import {createMemo, createSignal, onCleanup, untrack, type Accessor, type JSX} from 'solid-js'
import {Debouncer} from '@tanstack/pacer'
import {clamp} from 'es-toolkit'
import type {TriggerPosition} from '@conciv/types/config-types'
import {z} from 'zod'
import type {Kept} from './kept.js'
import type {MorphPart} from '../../lib/morph.js'
import {viewportHeight, viewportWidth, type Box, type LauncherLayout, type Size} from './layout.js'
import {
  TriggerCornerSchema,
  TriggerEdgeSchema,
  cornerAt,
  cornerCoords,
  directionCorner,
  isSideEdge,
  offScreenEdge,
  toPercent,
  toPixels,
  type Bounds,
  type DockSide,
  type TriggerCoords,
  type TriggerCorner,
  type TriggerEdge,
} from './geometry.js'

export {cornerAt, directionCorner, isSideEdge, quadrantCorner, stepAxis} from './geometry.js'
export type {DockSide, TriggerCoords, TriggerCorner, TriggerEdge} from './geometry.js'

export const SpotSchema = z.object({
  triggerCoords: z.object({x: z.number(), y: z.number()}).optional(),
  triggerCorner: TriggerCornerSchema.optional(),
  triggerEdge: TriggerEdgeSchema.optional(),
})

export const MagneticSchema = z.object({on: z.boolean()})

export type Spot = z.infer<typeof SpotSchema>

const HOT_CORNER_SNAP = 72
const HOT_CORNER_HOLD_MS = 2000
const TRIGGER_EDGE_TAB_LENGTH = 44
const TRIGGER_EDGE_TAB_PAD = 8
export const MIN_SPEED = 0.1
export const DRAG_THRESHOLD = 4
const VIEWPORT_MARGIN = 16
const CENTER_PERCENT = 50
const FULL_PERCENT = 100

function isUnset(spot: Spot): boolean {
  return !spot.triggerCoords && !spot.triggerCorner && !spot.triggerEdge
}

function alongEdge(options: {at: TriggerCoords | null; vertical: boolean}): number | undefined {
  return options.vertical ? options.at?.y : options.at?.x
}

export function seedSpot(position: TriggerPosition): Spot {
  if (position === 'middle-left') return {triggerCoords: {x: 0, y: CENTER_PERCENT}}
  if (position === 'middle-right') return {triggerCoords: {x: FULL_PERCENT, y: CENTER_PERCENT}}
  return {triggerCorner: position}
}

export type LauncherDock = {
  side: Accessor<DockSide | null>
  allowed: Accessor<boolean>
  tab: Accessor<number | undefined>
  set: (at: DockSide | 'float') => void
  drop: (input: {at: DockSide; tab: number}) => void
  box: (options: {at: DockSide; viewport: Size}) => Box
  gutter: number
  parts: (options?: {launcher?: boolean}) => MorphPart[]
  arrive: (element: HTMLElement) => void
}

export function dockMarkStyle(width: number): JSX.CSSProperties {
  return {width: `${width}px`}
}

export function createLauncherSpot(options: {
  layout: LauncherLayout
  dock: LauncherDock
  spot: Kept<Spot>
  seed: Spot
  magnetic: Accessor<boolean>
  open: Accessor<boolean>
}) {
  const {layout, dock} = options
  const current = (): Spot => (isUnset(options.spot.value()) ? options.seed : options.spot.value())
  const keep = (change: Partial<Spot>): void => options.spot.set({...untrack(current), ...change})
  const [element, setElement] = createSignal<HTMLElement>()
  const [coords, setCoordsSignal] = createSignal<TriggerCoords | null>(null)
  const setCoords = (next: TriggerCoords | null): void => {
    setCoordsSignal(next)
    const el = element()
    layout.setLauncher(
      next && el?.isConnected ? {left: next.x, top: next.y, width: el.offsetWidth, height: el.offsetHeight} : null,
    )
  }
  const pinnedCorner = (): TriggerCorner | null => current().triggerCorner ?? null
  const setPinnedCorner = (corner: TriggerCorner | null): void => keep({triggerCorner: corner ?? undefined})
  const [hotCorner, setHotCorner] = createSignal<TriggerCorner | null>(null)
  const tuckedEdge = (): TriggerEdge | null => current().triggerEdge ?? null
  const setTuckedEdge = (edge: TriggerEdge | null): void => keep({triggerEdge: edge ?? undefined})
  const noSideDock = (): boolean => !dock.allowed()
  const side = (): DockSide | null => (noSideDock() ? null : dock.side())
  const tucked = (): TriggerEdge | null => {
    const edge = tuckedEdge()
    return isSideEdge(edge) && !noSideDock() ? null : edge
  }
  const dockedEdge = (): TriggerEdge | null => side() ?? tucked()
  const setDockedEdge = (edge: TriggerEdge | null): void => {
    setTuckedEdge(isSideEdge(edge) && !noSideDock() ? null : edge)
    dock.set(isSideEdge(edge) && !noSideDock() ? edge : 'float')
  }
  const [hoverEdge, setHoverEdge] = createSignal<TriggerEdge | null>(null)
  const [hotSide, setHotSide] = createSignal<DockSide | null>(null)
  const [shiftMagnetic, setShiftMagnetic] = createSignal(false)

  const footer = createMemo(() => side() !== null && options.open())
  const footerStyle = (): JSX.CSSProperties => {
    const at = side()
    if (!at) return {}
    const box = dock.box({at, viewport: layout.viewport()})
    return {left: `${box.left}px`, width: `${box.width}px`, top: 'auto', bottom: '0'}
  }
  const stowed = createMemo(() => side() !== null && !options.open())
  const docked = createMemo(() => tucked() !== null || stowed())
  const shownEdge = createMemo(() => dockedEdge() ?? (isSideEdge(hoverEdge()) ? null : hoverEdge()))
  const magneticActive = createMemo(() => options.magnetic() || shiftMagnetic())

  const floatingBox = (el: HTMLElement): HTMLElement => {
    const mascot = el.firstElementChild
    return footer() && mascot instanceof HTMLElement ? mascot : el
  }
  const bounds = (el: HTMLElement): Bounds => ({
    minX: VIEWPORT_MARGIN,
    minY: VIEWPORT_MARGIN,
    maxX: viewportWidth() - floatingBox(el).offsetWidth - VIEWPORT_MARGIN,
    maxY: viewportHeight() - floatingBox(el).offsetHeight - VIEWPORT_MARGIN,
  })

  const hold: {snoozed: TriggerCorner | null} = {snoozed: null}
  const holdTimer = new Debouncer(
    () => {
      hold.snoozed = untrack(hotCorner)
      setHotCorner(null)
    },
    {wait: HOT_CORNER_HOLD_MS},
  )
  onCleanup(() => holdTimer.cancel())
  const cancelHold = (): void => holdTimer.cancel()
  const armHoldTimer = (): void => holdTimer.maybeExecute()

  const persist = (): void => {
    const el = element()
    const at = coords()
    const edges = el ? bounds(el) : null
    options.spot.set({
      triggerCoords:
        edges && at
          ? {
              x: toPercent({pos: at.x, min: edges.minX, max: edges.maxX}),
              y: toPercent({pos: at.y, min: edges.minY, max: edges.maxY}),
            }
          : untrack(current).triggerCoords,
      triggerCorner: pinnedCorner() ?? undefined,
      triggerEdge: tuckedEdge() ?? undefined,
    })
    options.spot.save()
  }

  const hideToEdge = (edge: TriggerEdge): void => {
    setPinnedCorner(null)
    setHotCorner(null)
    setHoverEdge(null)
    setDockedEdge(edge)
    persist()
  }

  const edgeOffScreen = (input: {at: TriggerCoords; el: HTMLElement}): TriggerEdge | null => {
    const rect = input.el.getBoundingClientRect()
    return offScreenEdge({
      at: input.at,
      size: {width: rect.width, height: rect.height},
      viewport: {width: viewportWidth(), height: viewportHeight()},
    })
  }

  const edgeTabMax = (length: number): number =>
    Math.max(TRIGGER_EDGE_TAB_PAD, length - TRIGGER_EDGE_TAB_LENGTH - TRIGGER_EDGE_TAB_PAD)

  const tabAcross = (at: TriggerCoords | null): number | undefined => {
    if (!at) return undefined
    const height = element()?.offsetHeight ?? TRIGGER_EDGE_TAB_LENGTH
    return at.y + (height - TRIGGER_EDGE_TAB_LENGTH) / 2
  }

  const edgeTabStyle = (edge: TriggerEdge): JSX.CSSProperties => {
    const vertical = isSideEdge(edge)
    const max = edgeTabMax(vertical ? layout.viewport().height : layout.viewport().width)
    const onSide = side() === edge
    const kept = onSide ? dock.tab() : undefined
    const at = coords()
    const stored = current().triggerCoords
    const along =
      (kept === undefined ? undefined : toPixels({percent: kept, min: TRIGGER_EDGE_TAB_PAD, max})) ??
      (onSide ? tabAcross(at) : alongEdge({at, vertical})) ??
      toPixels({percent: (vertical ? stored?.y : stored?.x) ?? CENTER_PERCENT, min: TRIGGER_EDGE_TAB_PAD, max})
    const position = clamp(along, TRIGGER_EDGE_TAB_PAD, max)
    return vertical ? {top: `${position}px`} : {left: `${position}px`}
  }

  const dockOn = (at: DockSide): void => {
    const top = tabAcross(coords()) ?? TRIGGER_EDGE_TAB_PAD
    setTuckedEdge(null)
    dock.drop({at, tab: toPercent({pos: top, min: TRIGGER_EDGE_TAB_PAD, max: edgeTabMax(layout.viewport().height)})})
  }

  const cornerFor = (input: {
    at: TriggerCoords
    el: HTMLElement
    dx: number
    dy: number
    fallback: () => TriggerCorner
  }): TriggerCorner | null => {
    if (magneticActive()) return directionCorner({dx: input.dx, dy: input.dy, fallback: input.fallback()})
    return cornerAt({at: input.at, bounds: bounds(input.el)})
  }

  const pinTo = (input: {corner: TriggerCorner; el: HTMLElement}): void => {
    setPinnedCorner(input.corner)
    setHotCorner(null)
    setCoords(cornerCoords({corner: input.corner, bounds: bounds(input.el)}))
    persist()
  }

  const pointerSide = (x: number): DockSide | null => {
    if (x <= HOT_CORNER_SNAP) return 'left'
    return x >= viewportWidth() - HOT_CORNER_SNAP ? 'right' : null
  }

  const placeFromSettings = (el: HTMLElement): void => {
    const edges = bounds(el)
    const edge = tuckedEdge()
    if (isSideEdge(edge) && !noSideDock() && dock.side() === null) dock.set(edge)
    const corner = pinnedCorner()
    if (corner) {
      setCoords(cornerCoords({corner, bounds: edges}))
      return
    }
    const spot = current().triggerCoords ?? {x: FULL_PERCENT, y: FULL_PERCENT}
    setCoords({
      x: toPixels({percent: spot.x, min: edges.minX, max: edges.maxX}),
      y: toPixels({percent: spot.y, min: edges.minY, max: edges.maxY}),
    })
  }

  return {
    element,
    setElement,
    coords,
    setCoords,
    pinnedCorner,
    setPinnedCorner,
    hotCorner,
    setHotCorner,
    noSideDock,
    side,
    tucked,
    stowed,
    dockedEdge,
    setDockedEdge,
    hoverEdge,
    setHoverEdge,
    hotSide,
    setHotSide,
    setShiftMagnetic,
    footer,
    footerStyle,
    docked,
    shownEdge,
    magneticActive,
    bounds,
    hold,
    cancelHold,
    armHoldTimer,
    persist,
    hideToEdge,
    edgeOffScreen,
    edgeTabStyle,
    dockOn,
    cornerFor,
    pinTo,
    pointerSide,
    placeFromSettings,
  }
}

export type LauncherSpot = ReturnType<typeof createLauncherSpot>
