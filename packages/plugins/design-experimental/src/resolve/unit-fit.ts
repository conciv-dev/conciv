import {INSET_SIDES} from '../model/geometry.js'
import type {FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'

export type Unit = {
  readonly base: number
  readonly explained: number
  readonly stated: number
  readonly residuals: readonly number[]
}

const NOTHING = 0

const ONCE = 1

const SMALLEST_BASE_PX = 2

const LARGEST_BASE_PX = 64

const NEAR_ENOUGH_PX = 0.5

const EXPLAINS_ENOUGH = 0.8

const ENOUGH_DISTINCT = 3

export const readStatedSpacings = (tree: Tree<FomNode>): readonly number[] =>
  Object.values(tree.byKey).flatMap((node) => {
    const layout = node.autoLayout
    if (layout === null) return []
    const padding = layout.padding
    const edges = padding === null ? [] : INSET_SIDES.map((side) => padding[side])
    return [...(layout.gap === null ? [] : [layout.gap]), ...edges].filter(
      (spacing): spacing is number => spacing !== null && Number.isFinite(spacing) && spacing > NOTHING,
    )
  })

export const countsWhole = (input: {readonly spacing: number; readonly base: number}): number | null => {
  const multiple = Math.round(input.spacing / input.base)
  return multiple >= NOTHING && Math.abs(input.spacing - multiple * input.base) <= NEAR_ENOUGH_PX ? multiple : null
}

const counts = (input: {readonly spacing: number; readonly base: number}): boolean => {
  const multiple = countsWhole(input)
  return multiple !== null && multiple >= ONCE
}

const descendingBases = (largest: number): readonly number[] =>
  Array.from({length: Math.max(NOTHING, largest - SMALLEST_BASE_PX + ONCE)}, (_unused, step) => largest - step)

export const fitUnit = (spacings: readonly number[]): Unit | null => {
  const distinct = new Set(spacings)
  if (distinct.size < ENOUGH_DISTINCT) return null
  const largest = Math.min(LARGEST_BASE_PX, Math.floor(Math.max(...spacings)))
  for (const base of descendingBases(largest)) {
    const explained = spacings.filter((spacing) => counts({spacing, base})).length
    if (explained / spacings.length < EXPLAINS_ENOUGH) continue
    const residuals = [...distinct]
      .filter((spacing) => !counts({spacing, base}))
      .toSorted((left, right) => left - right)
    return {base, explained, stated: spacings.length, residuals}
  }
  return null
}
