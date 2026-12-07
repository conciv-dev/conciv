import type {TriggerPosition} from '@conciv/types/config-types'
import {z} from 'zod'
import {
  readSide,
  spotBox,
  TriggerCornerSchema,
  TriggerEdgeSchema,
  type TriggerCorner,
  type TriggerEdge,
} from './geometry.js'
import type {Size} from './layout.js'

export type Spot = {kind: 'point'; x: number; y: number} | {kind: 'corner'; corner: TriggerCorner}
export type Side = {vertical: 'above' | 'below'; horizontal: 'left' | 'right'}
export type Floating = {kind: 'floating'; spot: Spot; side: Side}
export type Docked = {kind: 'docked'; edge: TriggerEdge; tab: number; home: Floating}
export type Place = Floating | Docked

const PercentSchema = z.number().min(0).max(100)

const SpotSchema: z.ZodType<Spot> = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('point'), x: PercentSchema, y: PercentSchema}),
  z.object({kind: z.literal('corner'), corner: TriggerCornerSchema}),
])

const FloatingSchema = z.object({
  kind: z.literal('floating'),
  spot: SpotSchema,
  side: z.object({vertical: z.enum(['above', 'below']), horizontal: z.enum(['left', 'right'])}),
})

export const PlaceSchema: z.ZodType<Place> = z.discriminatedUnion('kind', [
  FloatingSchema,
  z.object({kind: z.literal('docked'), edge: TriggerEdgeSchema, tab: PercentSchema, home: FloatingSchema}),
])

export function seedPlace({
  position,
  viewport,
  launcher,
}: {
  position: TriggerPosition
  viewport: Size
  launcher: Size
}): Place {
  const spot: Spot =
    position === 'middle-left' || position === 'middle-right'
      ? {kind: 'point', x: position === 'middle-left' ? 0 : 100, y: 50}
      : {kind: 'corner', corner: position}
  return {kind: 'floating', spot, side: readSide({launcher: spotBox({spot, viewport, launcher}), viewport})}
}

export function readHome(place: Place): Floating {
  return place.kind === 'docked' ? place.home : place
}
