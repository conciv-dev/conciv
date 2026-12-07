import {clamp} from 'es-toolkit'
import {z} from 'zod'
import type {Size} from './layout.js'

export const TriggerCornerSchema = z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right'])
export const TriggerEdgeSchema = z.enum(['top', 'bottom', 'left', 'right'])

export type TriggerCorner = z.infer<typeof TriggerCornerSchema>
export type TriggerEdge = z.infer<typeof TriggerEdgeSchema>
export type TriggerCoords = {x: number; y: number}
export type Bounds = {minX: number; minY: number; maxX: number; maxY: number}
export type SideEdge = Extract<TriggerEdge, 'left' | 'right'>

const HOT_CORNER_SNAP = 72
const FRICTION = 0.95
const RESTITUTION = 0.5
const DIRECTION_DEADZONE = 8
const DIRECTION_AXIS_RATIO = 0.5
const FULL_PERCENT = 100

export function cornerAt(options: {at: TriggerCoords; bounds: Bounds; snap?: number}): TriggerCorner | null {
  const {at, bounds, snap = HOT_CORNER_SNAP} = options
  const nearY = at.y - bounds.minY <= snap || bounds.maxY - at.y <= snap
  const nearX = at.x - bounds.minX <= snap || bounds.maxX - at.x <= snap
  if (!nearY || !nearX) return null
  return `${at.y - bounds.minY <= snap ? 'top' : 'bottom'}-${at.x - bounds.minX <= snap ? 'left' : 'right'}`
}

export function cornerCoords(options: {corner: TriggerCorner; bounds: Bounds}): TriggerCoords {
  const {corner, bounds} = options
  return {
    x: clamp(corner.endsWith('left') ? bounds.minX : bounds.maxX, bounds.minX, Math.max(bounds.minX, bounds.maxX)),
    y: clamp(corner.startsWith('top') ? bounds.minY : bounds.maxY, bounds.minY, Math.max(bounds.minY, bounds.maxY)),
  }
}

export function directionCorner(options: {
  dx: number
  dy: number
  fallback: TriggerCorner | null
  deadzone?: number
}): TriggerCorner | null {
  const {dx, dy, fallback, deadzone = DIRECTION_DEADZONE} = options
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  if (ax <= deadzone && ay <= deadzone) return fallback
  const up = ay > deadzone && ay >= ax * DIRECTION_AXIS_RATIO ? dy < 0 : (fallback?.startsWith('top') ?? false)
  const left = ax > deadzone && ax >= ay * DIRECTION_AXIS_RATIO ? dx < 0 : (fallback?.endsWith('left') ?? false)
  return `${up ? 'top' : 'bottom'}-${left ? 'left' : 'right'}`
}

export function quadrantCorner(options: {at: TriggerCoords; size: Size; viewport: Size}): TriggerCorner {
  const {at, size, viewport} = options
  const vertical = at.y + size.height / 2 < viewport.height / 2 ? 'top' : 'bottom'
  const horizontal = at.x + size.width / 2 < viewport.width / 2 ? 'left' : 'right'
  return `${vertical}-${horizontal}`
}

export function offScreenEdge(options: {at: TriggerCoords; size: Size; viewport: Size}): TriggerEdge | null {
  const {at, size, viewport} = options
  const centerX = at.x + size.width / 2
  const centerY = at.y + size.height / 2
  if (centerX <= 0) return 'left'
  if (centerX >= viewport.width) return 'right'
  if (centerY <= 0) return 'top'
  if (centerY >= viewport.height) return 'bottom'
  return null
}

export function stepAxis(options: {pos: number; vel: number; min: number; max: number}): {pos: number; vel: number} {
  const {pos, vel, min, max} = options
  const next = pos + vel
  const slowed = vel * FRICTION
  if (next <= min) return {pos: min, vel: -slowed * RESTITUTION}
  if (next >= max) return {pos: max, vel: -slowed * RESTITUTION}
  return {pos: next, vel: slowed}
}

export function toPercent(options: {pos: number; min: number; max: number}): number {
  const {pos, min, max} = options
  return max > min ? clamp(((pos - min) / (max - min)) * FULL_PERCENT, 0, FULL_PERCENT) : 0
}

export function toPixels(options: {percent: number; min: number; max: number}): number {
  const {percent, min, max} = options
  return min + (Math.max(max, min) - min) * (clamp(percent, 0, FULL_PERCENT) / FULL_PERCENT)
}

export function isSideEdge(edge: TriggerEdge | null): edge is SideEdge {
  return edge === 'left' || edge === 'right'
}
