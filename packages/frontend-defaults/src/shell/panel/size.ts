import {createMemo, type Accessor} from 'solid-js'
import {createStore} from 'solid-js/store'
import {z} from 'zod'
import {useFloatingPanel, type FloatingPanelAxis} from '@conciv/ui-kit-system'
import {clamp} from 'es-toolkit'
import {PANEL} from '@internal/uno-preset/panel'
import {GUTTER, isSideEdge, stackRoom, type TriggerEdge} from '../launcher/geometry.js'
import {DOCK_MAX_FRACTION, type DockHost} from './dock.js'
import type {Kept} from '../launcher/kept.js'
import {remToPx, type LauncherLayout, type Size} from '../launcher/layout.js'
import type {Boxes} from '../launcher/boxes.js'

export const SHEET_DEFAULT = 0.7
const PANEL_MIN: Size = {width: 22.5, height: 22.5}
const COLLAPSE_BELOW: number | null = null

export const PanelSizeSchema = z.object({width: z.number(), height: z.number()})
export const SheetSchema = z.object({height: z.number()})
const KEY_STEP = 24
const DOCK_KEY_STEP = 10
const SHEET_KEY_STEP = 16
const SHEET_KEY_STEP_LARGE = 64
const HALF_PIXEL = 0.5

export type Axis = FloatingPanelAxis
export type LitBy = 'hover' | 'focus' | 'press'

export function panelMinSize(rem: number): Size {
  return {width: PANEL_MIN.width * rem, height: PANEL_MIN.height * rem}
}

export function sheetHeight(options: {viewport: Size; share: number; rem: number}): number {
  const {viewport, share, rem} = options
  const most = Math.max(0, viewport.height - GUTTER)
  return Math.min(most, Math.max(panelMinSize(rem).height, share * viewport.height))
}

function panelMin(): Size {
  return panelMinSize(remToPx(1))
}

export function panelDefault(box: Size): Size {
  const height = box.height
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

type ResizeMode = 'float' | 'sheet' | TriggerEdge

const DRAWER_AXIS: Record<TriggerEdge, Axis> = {left: 'e', right: 'w', top: 's', bottom: 'n'}

const ARROWS = {
  n: {grow: 'ArrowUp', shrink: 'ArrowDown'},
  s: {grow: 'ArrowDown', shrink: 'ArrowUp'},
  w: {grow: 'ArrowLeft', shrink: 'ArrowRight'},
  e: {grow: 'ArrowRight', shrink: 'ArrowLeft'},
}

function dispatchedOnElement(
  event: KeyboardEvent,
): event is KeyboardEvent & {currentTarget: HTMLElement; target: Element} {
  return event.currentTarget instanceof HTMLElement && event.target instanceof Element
}

export function createPanelSize(options: {
  layout: LauncherLayout
  boxes: Accessor<Boxes>
  sheet: Accessor<boolean>
  dock: Pick<DockHost, 'drawer' | 'size' | 'minSize'>
  stored: {size: Kept<Size>; sheet: Kept<number>; dockWidth: Kept<number>; dockHeight: Kept<number>}
  isOpen: Accessor<boolean>
  open: () => void
  close: () => void
}) {
  const {layout, boxes, dock, stored} = options
  const mode = (): ResizeMode => (options.sheet() ? 'sheet' : (dock.drawer() ?? 'float'))
  const viewport = layout.viewport
  const sheetPx = (): number => sheetHeight({viewport: viewport(), share: stored.sheet.value(), rem: remToPx(1)})
  const placed = () => ({...boxes().panel.box, ...boxes().panel.side})

  const size = (): Size => {
    const look = mode()
    if (look === 'float') {
      const {width, height} = placed()
      return {width, height}
    }
    if (look === 'sheet') return {width: viewport().width, height: sheetPx()}
    return isSideEdge(look)
      ? {width: dock.size(look), height: viewport().height}
      : {width: viewport().width, height: dock.size(look)}
  }

  const launcherIn = () => ({launcher: boxes().launcher.box, viewport: viewport()})
  const besideLauncher = (): boolean => {
    const panel = placed()
    const {launcher} = launcherIn()
    return panel.top < launcher.top + launcher.height && panel.top + panel.height > launcher.top
  }

  const floatingRoom = (): Size => {
    const panel = placed()
    const {width, height} = viewport()
    return {
      width: Math.max(
        0,
        panel.horizontal === 'right' ? panel.left + panel.width - GUTTER : width - GUTTER - panel.left,
      ),
      height: Math.max(0, panel.vertical === 'above' ? panel.top + panel.height - GUTTER : height - GUTTER - panel.top),
    }
  }

  const max = createMemo((): Size => {
    const look = mode()
    const {width, height} = viewport()
    if (look === 'sheet') return {width, height: Math.max(0, height - GUTTER)}
    if (look === 'float') return floatingRoom()
    return isSideEdge(look) ? {width: width * DOCK_MAX_FRACTION, height} : {width, height: height * DOCK_MAX_FRACTION}
  })

  const min = createMemo((): Size => {
    const look = mode()
    const limits = max()
    const float = panelMin()
    if (look === 'float') {
      const shortest = besideLauncher() ? Math.max(float.height, stackRoom(launcherIn()) + HALF_PIXEL) : float.height
      return {width: Math.min(float.width, limits.width), height: Math.min(shortest, limits.height)}
    }
    if (look === 'sheet') return {width: limits.width, height: Math.min(float.height, limits.height)}
    const minimum = dock.minSize()
    return isSideEdge(look)
      ? {width: Math.min(minimum, limits.width), height: limits.height}
      : {width: limits.width, height: Math.min(minimum, limits.height)}
  })

  function currentStore(look: ResizeMode) {
    if (look === 'float') return stored.size
    if (look === 'sheet') return stored.sheet
    return isSideEdge(look) ? stored.dockWidth : stored.dockHeight
  }

  const floor = createMemo((): Size => {
    const limits = min()
    const look = mode()
    if (look === 'float') return COLLAPSE_BELOW === null ? limits : {...limits, height: 0}
    if (look === 'sheet') return limits
    return isSideEdge(look) ? {...limits, width: 0} : {...limits, height: 0}
  })

  const collapses = (look: ResizeMode, next: Size): boolean => {
    if (look === 'sheet') return false
    if (look === 'float') return COLLAPSE_BELOW !== null && next.height < COLLAPSE_BELOW
    return isSideEdge(look) ? next.width < min().width : next.height < min().height
  }

  function setSize(look: ResizeMode, next: Size) {
    if (look === 'float') {
      const visible = size()
      const saved = stored.size.value()
      stored.size.set({
        width: next.width === visible.width ? saved.width : next.width,
        height: next.height === visible.height ? saved.height : Math.max(next.height, min().height),
      })
    } else if (look === 'sheet') {
      const height = viewport().height
      if (height > 0) stored.sheet.set(next.height / height)
    } else if (isSideEdge(look)) stored.dockWidth.set(Math.round(next.width))
    else stored.dockHeight.set(Math.round(next.height))
  }

  const gesture: {mode: ResizeMode | null} = {mode: null}

  function showWhen(wanted: boolean): void {
    if (wanted === options.isOpen()) return
    if (wanted) options.open()
    else options.close()
  }

  const api = useFloatingPanel({
    ids: {content: 'conciv-chat-panel'},
    open: true,
    draggable: false,
    get size() {
      return size()
    },
    get minSize() {
      return floor()
    },
    get maxSize() {
      return max()
    },
    onSizeChange(details, change) {
      const save = change.source === 'agent'
      const look = mode()
      if (!save && !api().resizing) {
        const pressed = gesture.mode !== null
        gesture.mode = null
        currentStore(look).discard()
        if (pressed) showWhen(true)
        return
      }
      if (!save) gesture.mode ??= look
      if (!save && (gesture.mode !== look || !layout.settled())) return
      setSize(look, details.size)
      if (save) currentStore(look).save()
      else showWhen(!collapses(look, details.size))
    },
    onSizeChangeEnd(details) {
      const look = gesture.mode ?? mode()
      gesture.mode = null
      if (collapses(look, details.size)) currentStore(look).discard()
      else currentStore(look).save()
    },
  })

  const resizing = createMemo(() => api().resizing)

  const awayAxis = (): 'n' | 's' => (placed().vertical === 'above' ? 'n' : 's')
  const towardAxis = (): 'w' | 'e' => (placed().horizontal === 'right' ? 'w' : 'e')
  const offered = createMemo<Axis[]>((held) => {
    if (resizing()) return held
    const look = mode()
    if (look !== 'float') return [look === 'sheet' ? 'n' : DRAWER_AXIS[look]]
    const width = moves({length: placed().width, min: min().width, most: max().width})
    const height = moves({length: placed().height, min: min().height, most: max().height})
    const triggers: {axis: Axis; moves: boolean}[] = [
      {axis: towardAxis(), moves: width},
      {axis: awayAxis(), moves: height},
      {axis: `${awayAxis()}${towardAxis()}`, moves: width && height},
    ]
    return triggers.filter((trigger) => trigger.moves).map((trigger) => trigger.axis)
  }, [])

  const [lighting, setLighting] = createStore<Partial<Record<Axis, Partial<Record<LitBy, boolean>>>>>({})
  const light = ({axis, by, on}: {axis: Axis; by: LitBy; on: boolean}): void =>
    setLighting(axis, (kinds) => ({...kinds, [by]: on}))
  const lit = (ruler: Axis): boolean =>
    Object.entries(lighting).some(([axis, kinds]) => axis.includes(ruler) && Object.values(kinds).includes(true))

  function resizeByKey({axis, event}: {axis: Axis; event: KeyboardEvent}): void {
    if (!(axis === 'n' || axis === 's' || axis === 'e' || axis === 'w') || resizing()) return
    const keys = ARROWS[axis]
    const direction = keyStep({key: event.key, ...keys})
    if (!direction) return
    event.preventDefault()
    const look = mode()
    const step =
      direction *
      (look === 'float'
        ? KEY_STEP
        : look === 'sheet'
          ? event.shiftKey
            ? SHEET_KEY_STEP_LARGE
            : SHEET_KEY_STEP
          : DOCK_KEY_STEP)
    const dimension = axis === 'n' || axis === 's' ? 'height' : 'width'
    const current = size()
    const next = clamp(current[dimension] + step, min()[dimension], max()[dimension])
    setSize(look, {...current, [dimension]: next})
    currentStore(look).save()
  }

  function cancelResize(event: KeyboardEvent): void {
    const keydown = api().getContentProps().onKeyDown
    if (typeof keydown !== 'function' || !dispatchedOnElement(event)) return
    keydown(event)
  }

  const resetSize = (): void => {
    stored.size.set(panelDefault(viewport()))
    stored.size.save()
  }
  const resetSheet = (): void => {
    stored.sheet.set(SHEET_DEFAULT)
    stored.sheet.save()
  }

  return {
    placed,
    resizing,
    min,
    max,
    api,
    offered,
    light,
    lit,
    awayAxis,
    towardAxis,
    resizeByKey,
    cancelResize,
    resetSize,
    sheetPx,
    resetSheet,
  }
}

export type PanelSize = ReturnType<typeof createPanelSize>
