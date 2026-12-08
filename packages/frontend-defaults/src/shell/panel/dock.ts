import type {Accessor} from 'solid-js'
import {z} from 'zod'
import type {Kept} from '../launcher/kept.js'
import {remToPx, type Size} from '../launcher/layout.js'
import {isSideEdge, type TriggerEdge} from '../launcher/geometry.js'
import {DOCK_MAX_FRACTION} from '../launcher/boxes.js'

export const DockWidthSchema = z.object({width: z.number()})
export const DockHeightSchema = z.object({height: z.number()})

export const DOCK_DEFAULT_WIDTH = 500
export const DOCK_DEFAULT_HEIGHT = 400
const DOCK_MIN_REM = 12

export function createDock(options: {
  drawer: Accessor<TriggerEdge | null>
  viewport: Accessor<Size>
  stored: {width: Kept<number>; height: Kept<number>}
}) {
  const {drawer, viewport, stored} = options

  const kept = (edge: TriggerEdge): Kept<number> => (isSideEdge(edge) ? stored.width : stored.height)
  const limit = (edge: TriggerEdge): number =>
    (isSideEdge(edge) ? viewport().width : viewport().height) * DOCK_MAX_FRACTION
  const minSize = (): number => remToPx(DOCK_MIN_REM)
  const size = (edge: TriggerEdge): number => Math.min(kept(edge).value(), limit(edge))

  return {
    drawer,
    size,
    minSize,
  }
}

export type DockHost = ReturnType<typeof createDock>
