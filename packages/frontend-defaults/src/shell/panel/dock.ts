import {createSignal, untrack, type Accessor} from 'solid-js'
import {z} from 'zod'
import {makeEventListener} from '@solid-primitives/event-listener'
import {clamp} from 'es-toolkit'
import {playMorph, type MorphPart} from '../../lib/morph.js'
import type {Kept} from '../launcher/kept.js'
import {remToPx, type Box, type Size} from '../launcher/layout.js'
import {isSideEdge, type TriggerEdge} from '../launcher/geometry.js'
import type {Boxes} from '../launcher/boxes.js'

export const DockWidthSchema = z.object({width: z.number()})
export const DockHeightSchema = z.object({height: z.number()})

export const DOCK_DEFAULT_WIDTH = 500
export const DOCK_DEFAULT_HEIGHT = 400
const DOCK_KEY_STEP = 10
const DOCK_MIN_REM = 12
const DOCK_MAX_FRACTION = 0.9

export type MorphRefs = {place?: HTMLElement; launcher?: HTMLElement; tab?: HTMLElement}

type DockPress = {edge: TriggerEdge; start: number; size: number}

const GROW_KEY: Record<TriggerEdge, string> = {
  left: 'ArrowRight',
  right: 'ArrowLeft',
  top: 'ArrowDown',
  bottom: 'ArrowUp',
}
const SHRINK_KEY: Record<TriggerEdge, string> = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  top: 'ArrowUp',
  bottom: 'ArrowDown',
}

function morphItems(element: HTMLElement): HTMLElement[] {
  return [...element.children].filter((child) => child instanceof HTMLElement)
}

function tabRect(options: {tab: {box: Box; edge: TriggerEdge}; viewport: Size; outside: boolean}): DOMRect {
  const {tab, viewport, outside} = options
  const {box, edge} = tab
  const flush = {left: 0, right: viewport.width - box.width, top: 0, bottom: viewport.height - box.height}
  const beyond = {left: -box.width, right: viewport.width, top: -box.height, bottom: viewport.height}
  const at = (outside ? beyond : flush)[edge]
  return isSideEdge(edge)
    ? new DOMRect(at, box.top, box.width, box.height)
    : new DOMRect(box.left, at, box.width, box.height)
}

export function createDock(options: {
  refs: MorphRefs
  drawer: Accessor<TriggerEdge | null>
  boxes: Accessor<Boxes>
  viewport: Accessor<Size>
  stored: {width: Kept<number>; height: Kept<number>}
}) {
  const {refs, drawer, boxes, viewport, stored} = options
  const [press, setPress] = createSignal<DockPress | null>(null)

  const kept = (edge: TriggerEdge): Kept<number> => (isSideEdge(edge) ? stored.width : stored.height)
  const room = (edge: TriggerEdge): number =>
    (isSideEdge(edge) ? viewport().width : viewport().height) * DOCK_MAX_FRACTION
  const minSize = (): number => remToPx(DOCK_MIN_REM)
  const size = (edge: TriggerEdge): number => Math.min(kept(edge).value(), room(edge))
  const fit = (edge: TriggerEdge, value: number): number =>
    Math.round(clamp(value, Math.min(minSize(), room(edge)), room(edge)))

  const tabSpot = (outside: boolean): DOMRect | undefined => {
    const tab = boxes().tab
    return tab ? tabRect({tab, viewport: viewport(), outside}) : undefined
  }

  const parts = (input?: {launcher?: boolean}): MorphPart[] => {
    const place = refs.place
    const launcher = input?.launcher === false || !refs.launcher?.isConnected ? undefined : refs.launcher
    const tab = refs.tab?.isConnected ? refs.tab : undefined
    const intoTab = () => tabSpot(false)
    return [
      ...(place?.isConnected
        ? [{box: place, contents: morphItems(place), origin: '0 0', hidden: intoTab} satisfies MorphPart]
        : []),
      ...(launcher
        ? [{box: launcher, contents: morphItems(launcher), origin: 'center', hidden: intoTab} satisfies MorphPart]
        : []),
      ...(tab ? [{box: tab, contents: [], origin: '0 0', hidden: () => tabSpot(true)} satisfies MorphPart] : []),
    ]
  }

  const arrive = (element: HTMLElement): void =>
    playMorph(
      [],
      parts().filter((part) => part.box === element),
    )

  const along = (edge: TriggerEdge, event: PointerEvent): number => (isSideEdge(edge) ? event.clientX : event.clientY)

  const startDrag = (event: PointerEvent): void => {
    const edge = drawer()
    if (event.button !== 0 || !edge || !(event.currentTarget instanceof Element)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
    setPress({edge, start: along(edge, event), size: size(edge)})
  }

  makeEventListener(window, 'pointermove', (event: PointerEvent) => {
    const current = untrack(press)
    if (!current) return
    event.preventDefault()
    const moved = along(current.edge, event) - current.start
    const added = current.edge === 'right' || current.edge === 'bottom' ? -moved : moved
    kept(current.edge).set(fit(current.edge, current.size + added))
  })
  const stopDrag = (): void => {
    const current = untrack(press)
    if (!current) return
    setPress(null)
    kept(current.edge).save()
  }
  makeEventListener(window, 'pointerup', stopDrag)
  makeEventListener(window, 'pointercancel', stopDrag)

  const keys = (event: KeyboardEvent): void => {
    const edge = drawer()
    if (!edge) return
    const step = event.key === GROW_KEY[edge] ? 1 : event.key === SHRINK_KEY[edge] ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    kept(edge).set(fit(edge, size(edge) + step * DOCK_KEY_STEP))
  }
  const keysUp = (event: KeyboardEvent): void => {
    const edge = drawer()
    if (edge && (event.key === GROW_KEY[edge] || event.key === SHRINK_KEY[edge])) kept(edge).save()
  }

  return {
    drawer,
    size,
    minSize,
    resizing: () => press() !== null,
    parts,
    arrive,
    startDrag,
    keys,
    keysUp,
  }
}

export type DockHost = ReturnType<typeof createDock>
