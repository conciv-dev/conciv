import type {TriggerPosition} from '@conciv/types/config-types'
import {z} from 'zod'
import {
  TriggerCornerSchema,
  TriggerEdgeSchema,
  type TriggerCoords,
  type TriggerCorner,
  type TriggerEdge,
} from './geometry.js'

export type Spot = {kind: 'point'; x: number; y: number} | {kind: 'corner'; corner: TriggerCorner}
export type Settled = {kind: 'floating'; spot: Spot} | {kind: 'docked'; edge: TriggerEdge; tab: number; home: Spot}
export type Side = {vertical: 'above' | 'below'; horizontal: 'left' | 'right'}
export type Carry = {side: Side; height: number}
export type Gesture = {
  start: TriggerCoords
  at: TriggerCoords
  grab: TriggerCoords
  moved: boolean
  carry: Carry | null
  snoozed: TriggerCorner | null
  velocity: TriggerCoords
  lastT: number
  pointer: number
  on: 'launcher' | 'tab' | 'header' | 'foot'
}
export type PlaceState =
  | {phase: 'idle'; place: Settled; carry: Carry | null}
  | {phase: 'pressed' | 'dragging' | 'throwing'; place: Settled; gesture: Gesture}
  | {phase: 'pulling'; place: Extract<Settled, {kind: 'docked'}>; gesture: Gesture}

const PercentSchema = z.number().min(0).max(100)

const SpotSchema: z.ZodType<Spot> = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('point'), x: PercentSchema, y: PercentSchema}),
  z.object({kind: z.literal('corner'), corner: TriggerCornerSchema}),
])

export const SettledSchema: z.ZodType<Settled> = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('floating'), spot: SpotSchema}),
  z.object({kind: z.literal('docked'), edge: TriggerEdgeSchema, tab: PercentSchema, home: SpotSchema}),
])

export function seedPlace(position: TriggerPosition): Settled {
  if (position === 'middle-left') return {kind: 'floating', spot: {kind: 'point', x: 0, y: 50}}
  if (position === 'middle-right') return {kind: 'floating', spot: {kind: 'point', x: 100, y: 50}}
  return {kind: 'floating', spot: {kind: 'corner', corner: position}}
}

export function readPlace(stored: unknown, seed: Settled): Settled {
  const parsed = SettledSchema.safeParse(stored)
  return parsed.success ? parsed.data : seed
}

export function readHome(place: Settled): Spot {
  return place.kind === 'docked' ? place.home : place.spot
}
