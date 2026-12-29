import type {Ballot, Edge} from '../model/edge.js'
import type {AnyNode} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import type {Settled} from '../services/scorer.js'
import type {Differs, Inverts, Pairings} from '../services/solver.js'
import {readChildren} from './placement.js'
import {bestBallot} from './solver.js'

export type Lineage = {
  readonly parents: ReadonlyMap<string, string>
  readonly descendants: ReadonlyMap<string, number>
}

export const readLineage = (tree: Tree<AnyNode>): Lineage => {
  const keyed = new Map<AnyNode, string>(Object.entries(tree.byKey).map(([key, node]) => [node, key]))
  const parents = new Map<string, string>()
  for (const [node, key] of keyed)
    for (const child of readChildren(node)) {
      const childKey = keyed.get(child)
      if (childKey !== undefined) parents.set(childKey, key)
    }
  const descendants = new Map<string, number>()
  for (const key of keyed.values()) {
    let walk = parents.get(key)
    const seen = new Set<string>([key])
    while (walk !== undefined && !seen.has(walk)) {
      seen.add(walk)
      descendants.set(walk, (descendants.get(walk) ?? 0) + 1)
      walk = parents.get(walk)
    }
  }
  return {parents, descendants}
}

const readAncestors = (lineage: Lineage, key: string): readonly string[] => {
  const line: string[] = []
  const seen = new Set<string>([key])
  let walk = lineage.parents.get(key)
  while (walk !== undefined && !seen.has(walk)) {
    seen.add(walk)
    line.push(walk)
    walk = lineage.parents.get(walk)
  }
  return line
}

export const sitsUnder = (input: {readonly lineage: Lineage; readonly key: string; readonly over: string}): boolean =>
  readAncestors(input.lineage, input.key).includes(input.over)

export const readDepth =
  (lineage: Lineage) =>
  (key: string): number =>
    readAncestors(lineage, key).length

export const readDiffers =
  (lineage: Lineage): Differs =>
  (one, other) =>
    one.key !== other.key &&
    !sitsUnder({lineage, key: one.key, over: other.key}) &&
    !sitsUnder({lineage, key: other.key, over: one.key})

export const readInverts = (input: {
  readonly left: Lineage
  readonly right: Lineage
  readonly edges: readonly Pick<Edge, 'left' | 'right'>[]
}): Inverts => {
  const partnered = new Map(input.edges.map((edge) => [edge.left.key, edge.right.key]))
  return (pair) => {
    const parent = input.left.parents.get(pair.left)
    const over = parent === undefined ? undefined : partnered.get(parent)
    if (over === undefined || !sitsUnder({lineage: input.right, key: over, over: pair.right})) return null
    return `${pair.left} would pair to ${pair.right}, which sits above ${over}, the pair of its own parent ${parent}`
  }
}

export const NOTHING_INVERTS: Inverts = () => null

const agreesApartFromExtent = (ballots: readonly Ballot[], other: string): boolean => {
  const chosen = (ballots.find((ballot) => ballot.chosen) ?? bestBallot(ballots))?.score.terms
  const alternative = ballots.find((ballot) => ballot.candidate.key === other)?.score.terms
  if (chosen === undefined || alternative === undefined) return false
  return Object.entries(chosen).every(([term, value]) => term === 'extent' || alternative[term] === value)
}

type FirstPass = Pairings & {readonly left: Lineage; readonly right: Lineage}

const parentOfOnlyChild = (lineage: Lineage, key: string): string | undefined => {
  const parent = lineage.parents.get(key)
  return parent !== undefined && lineage.descendants.get(parent) === (lineage.descendants.get(key) ?? 0) + 1
    ? parent
    : undefined
}

const readNestedSupport = (input: FirstPass, shared: ReadonlyMap<string, number>) => {
  const unseated = new Map(input.refused.map(({node, tried}) => [node.key, tried]))
  const claimed = new Set(input.edges.map((edge) => edge.right.key))
  const supported = new Set<string>()
  const freeParent = (right: string) => {
    const over = parentOfOnlyChild(input.right, right)
    return over === undefined || claimed.has(right) || claimed.has(over) ? undefined : over
  }
  for (const [left, tried] of unseated) {
    const right = bestBallot(tried)?.candidate.key
    if (right === undefined || !shared.has(`${left}|${right}`)) continue
    const above = parentOfOnlyChild(input.left, left)
    const over = freeParent(right)
    if (above === undefined || over === undefined) continue
    const outer = unseated.get(above) ?? []
    if (bestBallot(outer)?.candidate.key !== right) continue
    if ([tried, outer].every((ballots) => agreesApartFromExtent(ballots, over))) {
      supported.add(`${above}|${over}`)
      supported.add(`${left}|${right}`)
    }
  }
  return supported
}

export const readSettled = (input: FirstPass): Settled => {
  const shared = new Map<string, number>()
  const partnered = new Map(
    input.edges.map((edge) => [edge.left.key, {edge, ancestors: readAncestors(input.right, edge.right.key)}]),
  )
  const count = (above: string, over: string) => {
    const cell = `${above}|${over}`
    shared.set(cell, (shared.get(cell) ?? 0) + 1)
  }
  for (const {edge, ancestors} of partnered.values()) {
    for (const above of readAncestors(input.left, edge.left.key)) {
      for (const over of ancestors) count(above, over)
      const outer = partnered.get(above)
      if (
        outer?.ancestors.includes(edge.right.key) &&
        edge.reason.by === 'vote' &&
        outer.edge.reason.by === 'vote' &&
        agreesApartFromExtent(edge.reason.ballots, outer.edge.right.key) &&
        agreesApartFromExtent(outer.edge.reason.ballots, edge.right.key)
      )
        count(above, edge.right.key)
    }
  }
  for (const cell of readNestedSupport(input, shared)) shared.set(cell, (shared.get(cell) ?? 0) + 1)
  return {
    below: (left: Ref, right: Ref) => ({
      shared: shared.get(`${left.key}|${right.key}`) ?? 0,
      left: input.left.descendants.get(left.key) ?? 0,
      right: input.right.descendants.get(right.key) ?? 0,
    }),
  }
}

export const NOTHING_SETTLED: Settled = {below: () => ({shared: 0, left: 0, right: 0})}

export type Astray = {readonly edge: Edge; readonly says: string}

const NO_ANCESTORS = 0

const sayAstray = (input: {readonly edge: Edge; readonly above: string; readonly frame: string}): string =>
  `${input.edge.left.key} would pair to ${input.edge.right.key}, which is no part of ${input.frame}, the pair its own ${input.above} settled`

export const readAstray = (input: {
  readonly left: Lineage
  readonly right: Lineage
  readonly edges: readonly Edge[]
}): readonly Astray[] => {
  const depth = new Map(
    input.edges.map((edge) => [edge.left.key, readAncestors(input.left, edge.left.key).length] as const),
  )
  const outward = input.edges.toSorted(
    (one, other) =>
      (depth.get(one.left.key) ?? NO_ANCESTORS) - (depth.get(other.left.key) ?? NO_ANCESTORS) ||
      (one.left.key < other.left.key ? -1 : 1),
  )
  const held = new Map<string, string>()
  const astray: Astray[] = []
  for (const edge of outward) {
    const [above] = readAncestors(input.left, edge.left.key).flatMap((key) => {
      const frame = held.get(key)
      return frame === undefined ? [] : [{key, frame}]
    })
    if (
      above === undefined ||
      above.frame === edge.right.key ||
      sitsUnder({lineage: input.right, key: edge.right.key, over: above.frame})
    ) {
      held.set(edge.left.key, edge.right.key)
      continue
    }
    astray.push({edge, says: sayAstray({edge, above: above.key, frame: above.frame})})
  }
  return astray
}
