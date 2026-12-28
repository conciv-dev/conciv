import {anchorsItsPair, SOLVED_KIND, type Edge} from '../model/edge.js'
import type {Mapping} from '../model/mapping.js'
import type {FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import type {PageClaim, PageStamp} from '../page/stamps.js'
import type {Declared} from './schemas.js'

const NAMES_NOTHING =
  'the page declares this design node and the design the call read holds no node under that key, so the declaration names nothing to compare against'

const PAIRED_ELSEWHERE =
  'the page declares this design node and the pairing this call settled does not join the two: the declaration is reported as it was made and the pair the solve preferred is named beside it, not in its place'

const SWALLOWED =
  'a settled pairing named this design node at this source place, no element on the page claims it, and no element the page stamps names that place, so either a component swallowed what was written there before it reached the DOM or that place has moved since the pairing was settled'

const solvedPairs = (mapping: Mapping): readonly Edge[] => mapping.edges.filter((edge) => edge.kind === SOLVED_KIND)

const bySide = (edges: readonly Edge[], side: (edge: Edge) => string): ReadonlyMap<string, Edge> => {
  const held = new Map<string, Edge>()
  for (const edge of edges.filter((one) => !anchorsItsPair(one))) held.set(side(edge), edge)
  for (const edge of edges.filter(anchorsItsPair)) held.set(side(edge), edge)
  return held
}

const readClaim = (input: {
  readonly claim: PageClaim
  readonly design: Tree<FomNode> | null
  readonly atPage: ReadonlyMap<string, Edge>
  readonly atDesign: ReadonlyMap<string, Edge>
}): Declared => {
  const {claim} = input
  if (input.design === null || input.design.byKey[claim.fom] === undefined)
    return {says: 'absent', design: claim.fom, node: claim.node, reason: NAMES_NOTHING}
  const pair = input.atPage.get(claim.node)
  if (pair !== undefined && pair.left.key === claim.fom)
    return {
      says: 'corroborated',
      design: claim.fom,
      node: claim.node,
      confidence: pair.confidence,
      margin: pair.margin,
    }
  return {
    says: 'contradicted',
    design: claim.fom,
    node: claim.node,
    paired: pair?.left.key ?? null,
    elsewhere: input.atDesign.get(claim.fom)?.right.key ?? null,
    reason: PAIRED_ELSEWHERE,
  }
}

export const readDeclared = (input: {
  readonly claims: readonly PageClaim[]
  readonly design: Tree<FomNode> | null
  readonly mapping: Mapping
  readonly planned: ReadonlyMap<string, string>
  readonly stamps: readonly PageStamp[]
}): readonly Declared[] => {
  const pairs = solvedPairs(input.mapping)
  const atPage = bySide(pairs, (edge) => edge.right.key)
  const atDesign = bySide(pairs, (edge) => edge.left.key)
  const stamped = new Set(input.stamps.map((stamp) => stamp.site))
  const claimed = input.claims.map((claim) => readClaim({claim, design: input.design, atPage, atDesign}))
  const arrived = new Set(input.claims.map((claim) => claim.fom))
  const unrendered = [...input.planned].flatMap((entry): readonly Declared[] => {
    const [site, node] = entry
    return stamped.has(site) || arrived.has(node) ? [] : [{says: 'unrendered', design: node, site, reason: SWALLOWED}]
  })
  return [...claimed, ...unrendered]
}
