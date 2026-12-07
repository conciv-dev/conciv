import {createMemo, createSignal, untrack, type Accessor} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {z} from 'zod'
import {useFloatingPanel, type FloatingPanelAxis} from '@conciv/ui-kit-system'
import {clamp} from 'es-toolkit'
import {PANEL} from '@internal/uno-preset/panel'
import type {Kept} from '../launcher/kept.js'
import {remToPx, viewportHeight, type LauncherLayout, type Size} from '../launcher/layout.js'
import {GUTTER, freeHeight, panelMinSize, type Boxes, type Placed} from '../launcher/boxes.js'

export const SHEET_DEFAULT = 0.7

export const PanelSizeSchema = z.object({width: z.number(), height: z.number()})
export const SheetSchema = z.object({height: z.number()})
const KEY_STEP = 24
const SHEET_KEY_STEP = 16
const SHEET_KEY_STEP_LARGE = 64
const HALF_PIXEL = 0.5

export type Axis = FloatingPanelAxis

export function panelMin(): Size {
  return panelMinSize(remToPx(1))
}

export function panelDefault(): Size {
  const height = viewportHeight()
  return {
    width: PANEL.defaultWidth,
    height: Math.min(PANEL.defaultHeight, height * PANEL.defaultHeightShare, height - remToPx(PANEL.heightInsetRem)),
  }
}

function moves(options: {length: number; min: number; most: number}): boolean {
  const {length, min, most} = options
  return length < most - HALF_PIXEL || length > min + HALF_PIXEL
}

function keyStep(options: {key: string; grow: string; shrink: string}): number {
  if (options.key === options.grow) return 1
  if (options.key === options.shrink) return -1
  return 0
}

type SheetPress = {y: number; height: number}

function isArrow(key: string): boolean {
  return key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight'
}

export function createPanelSize(options: {
  layout: LauncherLayout
  boxes: Accessor<Boxes>
  stored: {size: Kept<Size>; sheet: Kept<number>}
}) {
  const {layout, boxes} = options
  const stored = options.stored.size

  const placed = (): Placed => ({...boxes().panel.box, ...boxes().panel.side})
  const max = createMemo((): Size => ({
    width: Math.max(0, layout.viewport().width - GUTTER * 2),
    height: Math.max(
      0,
      freeHeight({launcher: boxes().launcher.box, viewport: layout.viewport(), vertical: placed().vertical}),
    ),
  }))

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
      return {width: placed().width, height: placed().height}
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
