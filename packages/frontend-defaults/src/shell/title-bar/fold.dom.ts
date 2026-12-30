import type {Scope} from '@zag-js/core'
import {getWindow} from '@zag-js/dom-query'

const FOLDED_HEIGHT = 30
export const FOLD_EASE = '--ease-expo'
const CUBIC_BEZIER = /^cubic-bezier\(([^)]*)\)$/

export type FoldEase = readonly [number, number, number, number]

export const LINEAR_EASE: FoldEase = [0, 0, 1, 1]

export const getRootId = (scope: Scope) => scope.ids?.root ?? `title-bar:${scope.id}:root`
export const getBarId = (scope: Scope) => scope.ids?.bar ?? `title-bar:${scope.id}:bar`
export const getRootEl = (scope: Scope) => scope.getById<HTMLElement>(getRootId(scope))
const getBarEl = (scope: Scope) => scope.getById<HTMLElement>(getBarId(scope))

export function readReach(scope: Scope): number {
  return Math.max(0, (getBarEl(scope)?.offsetHeight ?? 0) - FOLDED_HEIGHT)
}

export function readFoldEase(scope: Scope): FoldEase {
  const root = getRootEl(scope)
  if (!root) return LINEAR_EASE
  return readCubicBezier(getWindow(root).getComputedStyle(root).getPropertyValue(FOLD_EASE)) ?? LINEAR_EASE
}

function readCubicBezier(value: string): FoldEase | undefined {
  const points = CUBIC_BEZIER.exec(value.trim())?.[1]?.split(',') ?? []
  if (points.length !== 4) return undefined
  const [x1, y1, x2, y2] = points.map(Number)
  if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) return undefined
  return [x1, y1, x2, y2].some(Number.isNaN) ? undefined : [x1, y1, x2, y2]
}
