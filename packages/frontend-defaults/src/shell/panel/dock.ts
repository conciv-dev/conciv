import type {Accessor} from 'solid-js'
import {z} from 'zod'
import {playMorph, type MorphPart} from '../../lib/morph.js'
import type {Kept} from '../launcher/kept.js'
import {remToPx, type Box, type Size} from '../launcher/layout.js'
import {isSideEdge, type TriggerEdge} from '../launcher/geometry.js'
import {DOCK_MAX_FRACTION, type Boxes} from '../launcher/boxes.js'

export const DockWidthSchema = z.object({width: z.number()})
export const DockHeightSchema = z.object({height: z.number()})

export const DOCK_DEFAULT_WIDTH = 500
export const DOCK_DEFAULT_HEIGHT = 400
const DOCK_MIN_REM = 12

export type MorphRefs = {place?: HTMLElement; launcher?: HTMLElement; tab?: HTMLElement}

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

  const kept = (edge: TriggerEdge): Kept<number> => (isSideEdge(edge) ? stored.width : stored.height)
  const limit = (edge: TriggerEdge): number =>
    (isSideEdge(edge) ? viewport().width : viewport().height) * DOCK_MAX_FRACTION
  const minSize = (): number => remToPx(DOCK_MIN_REM)
  const size = (edge: TriggerEdge): number => Math.min(kept(edge).value(), limit(edge))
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

  return {
    drawer,
    size,
    minSize,
    parts,
    arrive,
  }
}

export type DockHost = ReturnType<typeof createDock>
