import {createHash} from 'node:crypto'
import type {Overlay} from './schema.js'

type Json = string | number | boolean | null | Json[] | {[key: string]: Json | undefined}

function compareCodePoints(left: string, right: string): number {
  const leftPoints = Array.from(left, (char) => char.codePointAt(0) ?? 0)
  const rightPoints = Array.from(right, (char) => char.codePointAt(0) ?? 0)
  const shared = Math.min(leftPoints.length, rightPoints.length)
  for (let index = 0; index < shared; index += 1) {
    const difference = (leftPoints[index] ?? 0) - (rightPoints[index] ?? 0)
    if (difference !== 0) return difference
  }
  return leftPoints.length - rightPoints.length
}

function canonicalize(value: Json): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((item) => canonicalize(item)).join(',')}]`
  const entries = Object.entries(value)
    .filter((entry): entry is [string, Json] => entry[1] !== undefined)
    .toSorted(([left], [right]) => compareCodePoints(left, right))
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalize(item)}`).join(',')}}`
}

export function canonicalOverlayJson(overlay: Overlay): string {
  return canonicalize(overlay)
}

export function hashOverlay(overlay: Overlay): string {
  return createHash('sha256').update(canonicalOverlayJson(overlay), 'utf8').digest('hex')
}
