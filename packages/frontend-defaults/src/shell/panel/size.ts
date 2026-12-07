import {createMemo, createSignal, untrack, type Accessor} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {z} from 'zod'
import {useFloatingPanel, type FloatingPanelAxis} from '@conciv/ui-kit-system'
import {clamp} from 'es-toolkit'
import type {Kept} from '../launcher/kept.js'
import {remToPx, viewportHeight, type Box, type LauncherLayout, type Size} from '../launcher/layout.js'
import type {LauncherDrag} from '../launcher/drag.js'

const PANEL_MIN_REM: Size = {width: 22.5, height: 22.5}
const COLLAPSE_BELOW: number | null = null
const PANEL_DEFAULT_WIDTH = 500
const PANEL_DEFAULT_HEIGHT = 750
const PANEL_DEFAULT_HEIGHT_FRACTION = 0.9
const PANEL_HEIGHT_INSET_REM = 7.5
export const SHEET_DEFAULT = 0.7

export const PanelSizeSchema = z.object({width: z.number(), height: z.number()})
export const SheetSchema = z.object({height: z.number()})
export const GUTTER = 16
const GAP = 8
const KEY_STEP = 24
const SHEET_KEY_STEP = 16
const SHEET_KEY_STEP_LARGE = 64
const HALF_PIXEL = 0.5

type Side = {vertical: 'above' | 'below'; horizontal: 'left' | 'right'}
export type Axis = FloatingPanelAxis
export type Placed = Box & Side

export function panelMin(): Size {
  return {width: remToPx(PANEL_MIN_REM.width), height: remToPx(PANEL_MIN_REM.height)}
}

export function panelDefault(): Size {
  const height = viewportHeight()
  return {
    width: PANEL_DEFAULT_WIDTH,
    height: Math.min(
      PANEL_DEFAULT_HEIGHT,
      height * PANEL_DEFAULT_HEIGHT_FRACTION,
      height - remToPx(PANEL_HEIGHT_INSET_REM),
    ),
  }
}

function readSide(options: {launcher: Box | null; viewport: Size}): Side {
  const {launcher, viewport} = options
  if (!launcher) return {vertical: 'above', horizontal: 'right'}
  const spaceAbove = launcher.top
  const spaceBelow = viewport.height - launcher.top - launcher.height
  return {
    vertical: spaceAbove >= spaceBelow ? 'above' : 'below',
    horizontal: launcher.left + launcher.width / 2 >= viewport.width / 2 ? 'right' : 'left',
  }
}

function freeHeight(options: {launcher: Box | null; viewport: Size; vertical: Side['vertical']}): number {
  const {launcher, viewport, vertical} = options
  if (!launcher) return viewport.height - GUTTER * 2
  if (vertical === 'above') return launcher.top - GAP - GUTTER
  return viewport.height - launcher.top - launcher.height - GAP - GUTTER
}

function clampSize(options: {size: Size; max: Size; min: Size}): Size {
  const {size, max, min} = options
  return {
    width: clamp(size.width, Math.min(min.width, max.width), max.width),
    height: clamp(size.height, Math.min(min.height, max.height), max.height),
  }
}

function placePanel(options: {launcher: Box | null; size: Size; viewport: Size; side: Side}): Placed {
  const {launcher, size, viewport, side} = options
  const anchor = launcher ?? {left: viewport.width - GUTTER, top: viewport.height - GUTTER, width: 0, height: 0}
  const top = side.vertical === 'above' ? anchor.top - GAP - size.height : anchor.top + anchor.height + GAP
  const left = side.horizontal === 'right' ? anchor.left + anchor.width - size.width : anchor.left
  return {
    ...side,
    width: size.width,
    height: size.height,
    left: clamp(left, GUTTER, Math.max(GUTTER, viewport.width - GUTTER - size.width)),
    top: clamp(top, GUTTER, Math.max(GUTTER, viewport.height - GUTTER - size.height)),
  }
}

export function launcherUnder(options: {panel: Box; launcher: Size; viewport: Size}): {launcher: Box; panel: Box} {
  const {panel, launcher, viewport} = options
  const right = panel.left + panel.width - launcher.width
  const above = panel.top + panel.height + GAP
  const left = right >= (viewport.width - launcher.width) / 2 ? right : panel.left
  const top = above >= (viewport.height - launcher.height) / 2 ? above : panel.top - GAP - launcher.height
  return onScreen({launcher: {...launcher, left, top}, panel, viewport})
}

export function panelOver(options: {launcher: Box; panel: Size; viewport: Size}): {launcher: Box; panel: Box} {
  const {launcher, panel, viewport} = options
  const placed = placePanel({launcher, size: panel, viewport, side: readSide({launcher, viewport})})
  return onScreen({launcher, panel: placed, viewport})
}

function onScreen(options: {launcher: Box; panel: Box; viewport: Size}): {launcher: Box; panel: Box} {
  const {launcher, panel, viewport} = options
  const outer = {
    left: Math.min(panel.left, launcher.left),
    top: Math.min(panel.top, launcher.top),
    right: Math.max(panel.left + panel.width, launcher.left + launcher.width),
    bottom: Math.max(panel.top + panel.height, launcher.top + launcher.height),
  }
  const dx = clamp(0, GUTTER - outer.left, viewport.width - GUTTER - outer.right)
  const dy = clamp(0, GUTTER - outer.top, viewport.height - GUTTER - outer.bottom)
  return {
    launcher: {...launcher, left: launcher.left + dx, top: launcher.top + dy},
    panel: {left: panel.left + dx, top: panel.top + dy, width: panel.width, height: panel.height},
  }
}

function moves(options: {length: number; min: number; most: number}): boolean {
  const {length, min, most} = options
  return length < most - HALF_PIXEL || length > min + HALF_PIXEL
}

function sameCorner(options: {from: Box; to: Box; side: Side}): boolean {
  const {from, to, side} = options
  const x = (box: Box): number => (side.horizontal === 'right' ? box.left + box.width : box.left)
  const y = (box: Box): number => (side.vertical === 'above' ? box.top : box.top + box.height)
  return x(from) === x(to) && y(from) === y(to)
}

function keyStep(options: {key: string; grow: string; shrink: string}): number {
  if (options.key === options.grow) return 1
  if (options.key === options.shrink) return -1
  return 0
}

type Carried = {drags: number; carrying: boolean; side: Side | null; height: number}

type CollapsePress = {y: number; height: number; away: 'n' | 's'}

type SheetPress = {y: number; height: number}

function isArrow(key: string): boolean {
  return key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight'
}

export function createPanelSize(options: {
  layout: LauncherLayout
  drag: LauncherDrag
  open: Accessor<boolean>
  close: () => void
  stored: {size: Kept<Size>; sheet: Kept<number>}
}) {
  const {layout, drag, open} = options
  const stored = options.stored.size

  const anchor = createMemo<{launcher: Box | null; viewport: Size; seen: Box | null}>(
    (held) => {
      const launcher = layout.launcher()
      const viewport = layout.viewport()
      const seen = held.seen
      const unmoved =
        open() &&
        held.launcher !== null &&
        launcher !== null &&
        seen !== null &&
        viewport === held.viewport &&
        sameCorner({from: seen, to: launcher, side: readSide({launcher: seen, viewport})})
      return unmoved ? {...held, seen: launcher} : {launcher, viewport, seen: launcher}
    },
    {launcher: null, viewport: untrack(layout.viewport), seen: null},
  )
  const anchorLauncher = (): Box | null => anchor().launcher

  const carried: Accessor<Carried> = createMemo<Carried>(
    (previous) => {
      const drags = drag.plainDrags()
      if (!open() || drags !== previous.drags) return {drags, carrying: false, side: null, height: 0}
      if (!drag.carriedFrom()) return previous.carrying ? {...previous, carrying: false} : previous
      if (previous.carrying) return previous
      const at: Placed = untrack(anchored)
      return {drags, carrying: true, side: {vertical: at.vertical, horizontal: at.horizontal}, height: at.height}
    },
    {drags: 0, carrying: false, side: null, height: 0},
  )
  const side = createMemo((): Side => {
    const launcher = anchorLauncher()
    const viewport = layout.viewport()
    const natural = readSide({launcher, viewport})
    const wanted = carried().side
    if (!wanted || !launcher) return natural
    const room = freeHeight({launcher, viewport, vertical: wanted.vertical})
    return room >= carried().height ? wanted : {...wanted, vertical: natural.vertical}
  })
  const max = createMemo((): Size => ({
    width: Math.max(0, layout.viewport().width - GUTTER * 2),
    height: Math.max(
      0,
      freeHeight({launcher: anchorLauncher(), viewport: layout.viewport(), vertical: side().vertical}),
    ),
  }))
  const size = createMemo((): Size => {
    const fitted = clampSize({size: stored.value(), max: max(), min: panelMin()})
    const held = carried()
    return held.side && !held.carrying ? {...fitted, height: Math.min(fitted.height, held.height)} : fitted
  })
  const anchored = createMemo((): Placed =>
    placePanel({launcher: anchorLauncher(), size: size(), viewport: layout.viewport(), side: side()}),
  )
  const carryStart = createMemo<Placed | null>((held) => (drag.carriedFrom() ? (held ?? untrack(anchored)) : null))
  const placed = (): Placed => {
    const start = carryStart()
    const from = drag.carriedFrom()
    const launcher = layout.launcher()
    if (!start || !from || !launcher) return anchored()
    return {...start, left: start.left + launcher.left - from.x, top: start.top + launcher.top - from.y}
  }

  const room = createMemo((): Size => ({
    width:
      placed().horizontal === 'right'
        ? placed().left + placed().width - GUTTER
        : layout.viewport().width - GUTTER - placed().left,
    height: max().height,
  }))

  const api = useFloatingPanel({
    ids: {content: 'conciv-chat-panel'},
    open: true,
    draggable: false,
    get size() {
      return size()
    },
    get minSize() {
      return panelMin()
    },
    get maxSize() {
      return room()
    },
    onSizeChange(details, change) {
      if (change.source === 'agent') {
        stored.set({width: details.size.width, height: details.size.height})
        stored.save()
        return
      }
      if (api().resizing) stored.set({width: details.size.width, height: details.size.height})
    },
    onSizeChangeEnd() {
      stored.save()
    },
  })

  const awayAxis = (): 'n' | 's' => (placed().vertical === 'above' ? 'n' : 's')
  const towardAxis = (): 'w' | 'e' => (placed().horizontal === 'right' ? 'w' : 'e')
  const offered = createMemo<Axis[]>((held) => {
    if (api().resizing) return held
    const width = moves({length: placed().width, min: panelMin().width, most: room().width})
    const height = moves({length: placed().height, min: panelMin().height, most: room().height})
    const triggers: {axis: Axis; moves: boolean}[] = [
      {axis: towardAxis(), moves: width},
      {axis: awayAxis(), moves: height},
      {axis: `${awayAxis()}${towardAxis()}`, moves: width && height},
    ]
    return triggers.filter((trigger) => trigger.moves).map((trigger) => trigger.axis)
  }, [])

  const heightKeys = (event: KeyboardEvent): void => {
    const above = placed().vertical === 'above'
    const step = keyStep({
      key: event.key,
      grow: above ? 'ArrowUp' : 'ArrowDown',
      shrink: above ? 'ArrowDown' : 'ArrowUp',
    })
    if (step === 0) return
    event.preventDefault()
    const height = clamp(placed().height + step * KEY_STEP, Math.min(panelMin().height, room().height), room().height)
    stored.set({width: placed().width, height})
  }
  const widthKeys = (event: KeyboardEvent): void => {
    const right = placed().horizontal === 'right'
    const step = keyStep({
      key: event.key,
      grow: right ? 'ArrowLeft' : 'ArrowRight',
      shrink: right ? 'ArrowRight' : 'ArrowLeft',
    })
    if (step === 0) return
    event.preventDefault()
    const width = clamp(placed().width + step * KEY_STEP, Math.min(panelMin().width, room().width), room().width)
    stored.set({width, height: placed().height})
  }
  const sizeKeysUp = (event: KeyboardEvent): void => {
    if (isArrow(event.key)) stored.save()
  }

  const sheet = options.stored.sheet
  const sheetPx = (): number =>
    Math.max(panelMin().height, Math.min(layout.viewport().height - GUTTER, sheet.value() * layout.viewport().height))
  const sheetFraction = (height: number): number =>
    clamp(height, panelMin().height, layout.viewport().height - GUTTER) / layout.viewport().height
  const [sheetPress, setSheetPress] = createSignal<SheetPress | null>(null)
  const startSheetDrag = (input: {panelElement: HTMLElement | undefined; event: PointerEvent}): void => {
    const {panelElement, event} = input
    if (event.button !== 0 || !panelElement || !(event.currentTarget instanceof Element)) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setSheetPress({y: event.clientY, height: panelElement.getBoundingClientRect().height})
  }
  makeEventListener(window, 'pointermove', (event: PointerEvent) => {
    const current = untrack(sheetPress)
    if (!current) return
    event.preventDefault()
    sheet.set(sheetFraction(current.height + current.y - event.clientY))
  })
  const stopSheetDrag = (): void => {
    if (!untrack(sheetPress)) return
    setSheetPress(null)
    sheet.save()
  }
  makeEventListener(window, 'pointerup', stopSheetDrag)
  makeEventListener(window, 'pointercancel', stopSheetDrag)
  const sheetKeys = (event: KeyboardEvent): void => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const step = (event.shiftKey ? SHEET_KEY_STEP_LARGE : SHEET_KEY_STEP) * (event.key === 'ArrowUp' ? 1 : -1)
    sheet.set(sheetFraction(sheetPx() + step))
  }
  const sheetKeysUp = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') sheet.save()
  }
  const resetSheet = (): void => {
    sheet.set(SHEET_DEFAULT)
    sheet.save()
  }

  const press: {current: CollapsePress | null} = {current: null}
  const startHeightPress = (event: PointerEvent): void => {
    if (COLLAPSE_BELOW === null || event.button !== 0) return
    press.current = {y: event.clientY, height: placed().height, away: awayAxis()}
  }
  makeEventListener(window, 'pointermove', (event: PointerEvent) => {
    const current = press.current
    if (!current) return
    const travelled = current.away === 'n' ? current.y - event.clientY : event.clientY - current.y
    if (COLLAPSE_BELOW === null || current.height + travelled >= COLLAPSE_BELOW) return
    press.current = null
    options.close()
  })
  const stopHeightPress = (): void => {
    press.current = null
  }
  makeEventListener(window, 'pointerup', stopHeightPress)
  makeEventListener(window, 'pointercancel', stopHeightPress)

  return {
    placed,
    room,
    api,
    offered,
    awayAxis,
    towardAxis,
    heightKeys,
    widthKeys,
    sizeKeysUp,
    startHeightPress,
    resetSize: () => {
      stored.set(panelDefault())
      stored.save()
    },
    sheetPx,
    sheetResizing: () => sheetPress() !== null,
    startSheetDrag,
    sheetKeys,
    sheetKeysUp,
    resetSheet,
  }
}

export type PanelSize = ReturnType<typeof createPanelSize>
