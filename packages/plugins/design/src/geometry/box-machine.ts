export * as BoxMachine from './box-machine.js'
import type {Box} from '../model/design.js'

export type Axis = 'x' | 'y'

export const EMPTY: Box = {x: 0, y: 0, w: 0, h: 0}

export function rounded(box: Box): Box {
  return {x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h)}
}

export function area(box: Box): number {
  return Math.max(0, box.w) * Math.max(0, box.h)
}

export function right(box: Box): number {
  return box.x + box.w
}

export function bottom(box: Box): number {
  return box.y + box.h
}

export function center(box: Box): {readonly x: number; readonly y: number} {
  return {x: box.x + box.w / 2, y: box.y + box.h / 2}
}

export function start(box: Box, axis: Axis): number {
  return axis === 'x' ? box.x : box.y
}

export function extent(box: Box, axis: Axis): number {
  return axis === 'x' ? box.w : box.h
}

export function end(box: Box, axis: Axis): number {
  return start(box, axis) + extent(box, axis)
}

export function union(boxes: readonly Box[]): Box {
  if (boxes.length === 0) return EMPTY
  const left = Math.min(...boxes.map((box) => box.x))
  const top = Math.min(...boxes.map((box) => box.y))
  const farRight = Math.max(...boxes.map(right))
  const farBottom = Math.max(...boxes.map(bottom))
  return {x: left, y: top, w: farRight - left, h: farBottom - top}
}

export function intersection(a: Box, b: Box): Box {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  return {x, y, w: Math.max(0, Math.min(right(a), right(b)) - x), h: Math.max(0, Math.min(bottom(a), bottom(b)) - y)}
}

export function overlapArea(a: Box, b: Box): number {
  return area(intersection(a, b))
}

export function intersects(a: Box, b: Box): boolean {
  return overlapArea(a, b) > 0
}

export function iou(a: Box, b: Box): number {
  const shared = overlapArea(a, b)
  const whole = area(a) + area(b) - shared
  return whole <= 0 ? 0 : shared / whole
}

export function expand(box: Box, by: number): Box {
  return {x: box.x - by, y: box.y - by, w: box.w + by * 2, h: box.h + by * 2}
}

export function inset(box: Box, by: number): Box {
  return {x: box.x + by, y: box.y + by, w: Math.max(0, box.w - by * 2), h: Math.max(0, box.h - by * 2)}
}

export function moved(box: Box, by: {readonly x: number; readonly y: number}): Box {
  return {...box, x: box.x + by.x, y: box.y + by.y}
}

export function sameBox(a: Box, b: Box, tolerance: number): boolean {
  return (
    Math.abs(a.x - b.x) <= tolerance &&
    Math.abs(a.y - b.y) <= tolerance &&
    Math.abs(right(a) - right(b)) <= tolerance &&
    Math.abs(bottom(a) - bottom(b)) <= tolerance
  )
}

export function contains(outer: Box, inner: Box, tolerance: number): boolean {
  return (
    inner.x >= outer.x - tolerance &&
    inner.y >= outer.y - tolerance &&
    right(inner) <= right(outer) + tolerance &&
    bottom(inner) <= bottom(outer) + tolerance
  )
}

export function containsPoint(box: Box, point: {readonly x: number; readonly y: number}): boolean {
  return point.x >= box.x && point.x <= right(box) && point.y >= box.y && point.y <= bottom(box)
}

export function centerDistance(a: Box, b: Box): number {
  const from = center(a)
  const to = center(b)
  return Math.hypot(from.x - to.x, from.y - to.y)
}

export function outsideWindow(a: Box, b: Box, window: {readonly overlapFloor: number; readonly nearCenterPx: number}) {
  return iou(a, b) < window.overlapFloor && centerDistance(a, b) > window.nearCenterPx
}

export function sharedSpan(a: Box, b: Box, axis: Axis): number {
  return Math.min(end(a, axis), end(b, axis)) - Math.max(start(a, axis), start(b, axis))
}

export function relative(box: Box, to: Box): Box {
  return {...box, x: box.x - to.x, y: box.y - to.y}
}
