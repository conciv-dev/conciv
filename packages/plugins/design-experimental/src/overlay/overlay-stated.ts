import {statesASide} from '../model/geometry.js'
import type {AutoLayout, FomNode} from '../model/nodes.js'
import {readPlacement, type Family} from '../pairing/placement.js'
import type {Tree} from '../model/tree.js'
import type {Positions, Stated} from './overlay-rpc.js'

const NOTHING = 0

const NO_GAP = 0

const ONE_CHILD = 1

const PAINTING_FAMILIES: readonly Family[] = ['text', 'graphic']

const STATES_NO_ARRANGEMENT: AutoLayout['align'] = 'start'

const STATES_NO_DISTRIBUTION: AutoLayout['justify'] = 'start'

const paintsSomething = (node: FomNode): boolean => {
  const placed = readPlacement(node)
  if (placed !== null && PAINTING_FAMILIES.includes(placed.family)) return true
  if (placed?.marked === true) return true
  return node.fills.length > NOTHING || node.stroke !== null || node.effects.length > NOTHING
}

const arrangesItsChildren = (layout: AutoLayout, children: number): boolean => {
  if (layout.padding !== null && statesASide(layout.padding)) return true
  if (layout.gap !== null && layout.gap !== NO_GAP) return true
  if (layout.wrap || layout.grow) return true
  if (layout.align !== STATES_NO_ARRANGEMENT || layout.justify !== STATES_NO_DISTRIBUTION) return true
  return children > ONE_CHILD
}

const positionsSomething = (node: FomNode): boolean => {
  if (node.reflow !== null) return true
  const layout = node.autoLayout
  return layout !== null && arrangesItsChildren(layout, node.children.length)
}

const readStated = (node: FomNode): Stated => {
  const paints = paintsSomething(node)
  const positions = positionsSomething(node)
  if (paints && positions) return 'paints-and-positions'
  if (paints) return 'paints'
  if (positions) return 'positions'
  return 'passes-through'
}

export const readStatedByKey = (tree: Tree<FomNode>): ReadonlyMap<string, Stated> =>
  new Map(Object.entries(tree.byKey).map(([key, node]) => [key, readStated(node)]))

export const readPositionsByKey = (tree: Tree<FomNode>): ReadonlyMap<string, Positions> =>
  new Map(
    Object.entries(tree.byKey).flatMap(([key, node]): readonly (readonly [string, Positions])[] =>
      node.autoLayout === null ? [] : [[key, node.autoLayout]],
    ),
  )
