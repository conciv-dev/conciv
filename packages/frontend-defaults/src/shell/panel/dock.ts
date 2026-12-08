import type {Accessor} from 'solid-js'
import {clamp} from 'es-toolkit'
import {z} from 'zod'
import type {Kept} from '../launcher/kept.js'
import {remToPx, type Size} from '../launcher/layout.js'
import {isSideEdge, type TriggerEdge} from '../launcher/geometry.js'

export const DockWidthSchema = z.object({width: z.number()})
export const DockHeightSchema = z.object({height: z.number()})

export const DOCK_DEFAULT_WIDTH = 500
export const DOCK_DEFAULT_HEIGHT = 400
export const DOCK_MAX_FRACTION = 0.9
const DOCK_MIN_REM = 12

export function drawerLength(options: {stored: number; length: number; rem: number}): number {
  const most = options.length * DOCK_MAX_FRACTION
  return clamp(options.stored, Math.min(DOCK_MIN_REM * options.rem, most), most)
}

export function createDock(options: {
  drawer: Accessor<TriggerEdge | null>
  viewport: Accessor<Size>
  stored: {width: Kept<number>; height: Kept<number>}
}) {
  const {drawer, viewport, stored} = options

  const kept = (edge: TriggerEdge): Kept<number> => (isSideEdge(edge) ? stored.width : stored.height)
  const minSize = (): number => remToPx(DOCK_MIN_REM)
  const size = (edge: TriggerEdge): number =>
    drawerLength({
      stored: kept(edge).value(),
      length: isSideEdge(edge) ? viewport().width : viewport().height,
      rem: remToPx(1),
    })

  return {
    drawer,
    size,
    minSize,
  }
}

export type DockHost = ReturnType<typeof createDock>
