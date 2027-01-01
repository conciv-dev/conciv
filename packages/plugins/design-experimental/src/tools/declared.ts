import type {Tree} from '../model/tree.js'
import type {FomNode} from '../model/nodes.js'
import type {Mapping} from '../model/mapping.js'
import type {Declared, DesignRef} from './schemas.js'
import {anchorsItsPair, type Edge, SOLVED_KIND} from '../model/edge.js'
import type {FomRefusal, FomRefused, PlannedFom} from '../identity/fom-sites.js'
import {type PageClaim, type PageStamp, readListedOpening} from '../page/stamps.js'

const NAMES_NOTHING =
  'the page declares this design node and no design this call read holds a node under that key, so the declaration names nothing to compare against'

const PAIRED_ELSEWHERE =
  'the page declares this design node and the pairing this call settled does not join the two: the declaration is reported as it was made and the pair the solve preferred is named beside it, not in its place'

const SWALLOWED =
  'a settled pairing named this design node at this source place, no element on the page claims it, and no element the page stamps names that place, so either a component swallowed what was written there before it reached the DOM or that place has moved since the pairing was settled'

const CROWDED =
  'a settled pairing joins this design node to that element and marks the seat crowded: a rival candidate scores within the margin this pairing separates seats by, so an id written there would name this node on an element the pairing cannot tell from that rival, and what would close it is a pair that separates from its rivals by that margin, which is a design node or an element the two can be told apart by'

const JOINED_UNDER =
  'a settled pairing joins this design node to that element inside a cover, joined under the design node that anchors that element rather than anchoring it itself, and the element names the node that anchors it, whether the cover joins them as a containment or as a part, so an id written there would name the anchor and this node would be read back as that one; what would close it is a pairing that seats this node on an element of its own, and until then the anchor carries the id and this node is named by the cover it was joined into'

const BELOW_FLOOR =
  'a settled pairing joins this design node to that element below the confidence a check verdict rests on, so an id written there would be asserted on a pair the check itself would not rest on, and what would close it is a pair that scores at or above that floor'

const TENTATIVE =
  'a settled pairing joins this design node to that element and the standing is tentative rather than matched, which is a pair that has not held for a second run yet, so what would close it is that same pair surviving another run'

const NO_SOURCE_PLACE =
  'no stamped component names a source place for the element this design node paired onto, so there is no opening for an id to be carried on, and what would close it is that element being rendered from a place the stamp pass reaches'

const PLACE_SHARED =
  'the source place that renders this element renders more than one element on this page, the way a list or a map does, and one of those rows could not be read back as a row at all, so every row of that opening is left unclaimed rather than one id landing on the wrong one, and what would close it is a key whose value is a plain read of the row it names, on that opening or on the nearest one above it that the page keys'

const ROW_SHARED =
  'the source place that renders this element renders more than one element on this page and two of its rows read back the same key, so the key does not tell this row from the other one that carries it; a key the pass can read back is not yet a key that names one row, and an ordinal key is the case where the two come apart, because it names a position rather than a row and the same position under a second parent reads the same key, so what would close it is a key whose value is read from the data of the row it names rather than from where that row sits'

const ROWS_BY_ORDER =
  'the page told this element apart from the others that place renders only by the order it appears in, so no id written there names this row rather than another: either the row carries no key prop the pass can read back, on the opening itself or on the nearest one above it, or the element is rendered by a component and the key written at that component call site never reached the DOM, because the component does not pass the props it is given on to the element it renders; what would close it is the row having a root the page keys, which is an opening keyed by a plain read of the row its data names, or, where a component renders the row, that component spreading the props it is given onto the element it renders, which carries the key written at its call site through to the DOM'

const NODE_SHARED =
  'the source place that renders this element is named by more than one design node, so an id written there would name one of them and silence the rest, and what would close it is a pairing that settles one design node on that place; the contest is over the one place the stamp pass writes, so the node naming it beside this one can belong to a design this call did not name, remembered against this route or another the project has measured'

const WHY_IT_WAS_NOT_MADE: Readonly<Record<FomRefusal, string>> = {
  crowded: CROWDED,
  'joined-under': JOINED_UNDER,
  'below-floor': BELOW_FLOOR,
  tentative: TENTATIVE,
  'no-source-place': NO_SOURCE_PLACE,
  'place-shared': PLACE_SHARED,
  'row-shared': ROW_SHARED,
  'rows-by-order': ROWS_BY_ORDER,
  'node-shared': NODE_SHARED,
}

const NO_FRAME_STATES_IT = 0

const solvedPairs = (mapping: Mapping): readonly Edge[] => mapping.edges.filter((edge) => edge.kind === SOLVED_KIND)

const bySide = (edges: readonly Edge[], side: (edge: Edge) => string): ReadonlyMap<string, Edge> => {
  const held = new Map<string, Edge>()
  for (const edge of edges.filter((one) => !anchorsItsPair(one))) held.set(side(edge), edge)
  for (const edge of edges.filter(anchorsItsPair)) held.set(side(edge), edge)
  return held
}

export type DeclaredFrame = {
  readonly design: DesignRef
  readonly tree: Tree<FomNode> | null
  readonly mapping: Mapping
  readonly planned: ReadonlyMap<string, PlannedFom>
  readonly refused: readonly FomRefused[]
}

type Sided = DeclaredFrame & {
  readonly atPage: ReadonlyMap<string, Edge>
  readonly atDesign: ReadonlyMap<string, Edge>
}

const sidedBy = (frame: DeclaredFrame): Sided => {
  const pairs = solvedPairs(frame.mapping)
  return {...frame, atPage: bySide(pairs, (edge) => edge.right.key), atDesign: bySide(pairs, (edge) => edge.left.key)}
}

const states = (frame: DeclaredFrame, fom: string): boolean => frame.tree?.byKey[fom] !== undefined

const readClaim = (input: {readonly claim: PageClaim; readonly frame: Sided}): Declared => {
  const {claim} = input
  const pair = input.frame.atPage.get(claim.node)
  if (pair !== undefined && pair.left.key === claim.fom)
    return {
      says: 'corroborated',
      frame: input.frame.design,
      design: claim.fom,
      node: claim.node,
      confidence: pair.confidence,
      margin: pair.margin,
    }
  return {
    says: 'contradicted',
    frame: input.frame.design,
    design: claim.fom,
    node: claim.node,
    paired: pair?.left.key ?? null,
    elsewhere: input.frame.atDesign.get(claim.fom)?.right.key ?? null,
    reason: PAIRED_ELSEWHERE,
  }
}

export const readDeclared = (input: {
  readonly claims: readonly PageClaim[]
  readonly frames: readonly DeclaredFrame[]
  readonly stamps: readonly PageStamp[]
}): readonly Declared[] => {
  const frames = input.frames.map(sidedBy)
  const stamped = new Set(
    input.stamps.flatMap((stamp) => {
      const row = readListedOpening({instance: stamp.node, opening: stamp.key})
      return row === null ? [] : [row]
    }),
  )
  const readSite = new Map(input.stamps.map((stamp) => [stamp.key, stamp.site] as const))
  const arrived = new Set(input.claims.map((claim) => claim.fom))
  const claimed = input.claims.flatMap((claim): readonly Declared[] => {
    const stating = frames.filter((frame) => states(frame, claim.fom))
    if (stating.length === NO_FRAME_STATES_IT)
      return [{says: 'absent', frame: null, design: claim.fom, node: claim.node, reason: NAMES_NOTHING}]
    return stating.map((frame) => readClaim({claim, frame}))
  })
  const unrendered = frames.flatMap((frame) =>
    [...frame.planned].flatMap((entry): readonly Declared[] => {
      const [row, one] = entry
      return stamped.has(row) || arrived.has(one.node)
        ? []
        : [{says: 'unrendered', frame: frame.design, design: one.node, site: one.opening, reason: SWALLOWED}]
    }),
  )
  const unclaimed = frames.flatMap((frame) =>
    frame.refused.flatMap((one): readonly Declared[] =>
      arrived.has(one.design)
        ? []
        : [
            {
              says: 'unclaimed',
              frame: frame.design,
              design: one.design,
              node: one.node,
              place: one.place === null ? null : (readSite.get(one.place) ?? one.place),
              failed: one.failed,
              why: WHY_IT_WAS_NOT_MADE[one.failed],
            },
          ],
    ),
  )
  return [...claimed, ...unrendered, ...unclaimed]
}
