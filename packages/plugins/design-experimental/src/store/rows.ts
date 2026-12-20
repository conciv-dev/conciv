import {edgeModels, EdgeSchema, type Ballot, type Edge, type EdgeKind, type EdgeReason} from '../model/edge.js'
import {
  StoredMappingSchema,
  type Mapping,
  type Standing,
  type Fingerprints,
  type StandingEntry,
  type StoredMapping,
} from '../model/mapping.js'
import type {BallotRow, EdgeRow} from '../model/row.js'
import type {Ref} from '../model/ref.js'

const address = (ref: Ref) => `${ref.model}:${ref.key}`

const readSides = (edge: Edge) => `${edge.kind}|${edge.left.key}|${edge.right.key}`

const standsOn = (standing: Standing): Edge | null => {
  if (standing.state === 'matched' || standing.state === 'tentative') return standing.edge
  return standing.state === 'lost' ? standing.was : null
}

export type EdgeWrite = EdgeRow & {readonly ballots: readonly Ballot[]}

const readBallots = (standing: Standing, edge: Edge | null): readonly Ballot[] => {
  if (standing.state === 'orphan') return standing.tried
  return edge !== null && edge.reason.by === 'vote' ? edge.reason.ballots : []
}

const DETAIL_OF_REASON: Readonly<Record<EdgeReason['by'], boolean>> = {
  stamp: false,
  cascade: false,
  vote: false,
  name: true,
  carried: true,
  declared: false,
}

const readDetail = (reason: EdgeReason): Readonly<Record<string, unknown>> | null => {
  if (!DETAIL_OF_REASON[reason.by]) return null
  const {by: _tag, ...rest} = reason
  return rest
}

const NO_EDGE = {
  rightKey: null,
  cardinality: null,
  confidence: null,
  margin: null,
  pinned: null,
  reason: null,
  reasonDetail: null,
  movedFrom: null,
  movedWhy: null,
}

const edgeColumns = (edge: Edge | null) =>
  edge === null
    ? NO_EDGE
    : {
        rightKey: edge.right.key,
        cardinality: edge.cardinality,
        confidence: edge.confidence,
        margin: edge.margin,
        pinned: edge.pinned,
        reason: edge.reason.by,
        reasonDetail: readDetail(edge.reason),
        movedFrom: edge.moved === null ? null : edge.moved.from,
        movedWhy: edge.moved === null ? null : edge.moved.why,
      }

const MISPLACED_STANDING = 'a standing is held at the node its edge leaves, and this one is not'

const UNSTANDING = 'an edge in a mapping carries no standing, and the table keeps one row per standing'

const UNNAMED_KIND = 'a mapping whose only standing is an orphan does not say which kinds it paired'

const UNREADABLE_EDGE = 'a stored row holds a right side, and the edge it holds does not fit the edge contract'

const readOnlyKind = (mapping: Mapping): EdgeKind => {
  const kinds = new Set(mapping.edges.map((edge) => edge.kind))
  const only = [...kinds]
  if (only.length !== 1 || only[0] === undefined) throw new Error(UNNAMED_KIND)
  return only[0]
}

export const rowsOfMapping = (mapping: Mapping): readonly EdgeWrite[] => {
  const rows = mapping.standings.map((entry): EdgeWrite => {
    const edge = standsOn(entry.standing)
    if (edge !== null && address(edge.left) !== address(entry.node)) throw new Error(MISPLACED_STANDING)
    return {
      kind: edge?.kind ?? readOnlyKind(mapping),
      leftKey: entry.node.key,
      state: entry.standing.state,
      runs: entry.standing.state === 'matched' || entry.standing.state === 'tentative' ? entry.standing.runs : 0,
      missing: entry.standing.state === 'lost' ? entry.standing.missing : 0,
      ...edgeColumns(edge),
      ballots: readBallots(entry.standing, edge),
    }
  })
  const stood = new Set(
    mapping.standings.flatMap((entry) => {
      const edge = standsOn(entry.standing)
      return edge === null ? [] : [readSides(edge)]
    }),
  )
  if (mapping.edges.some((edge) => !stood.has(readSides(edge)))) throw new Error(UNSTANDING)
  return rows
}

const readReason = (row: EdgeRow, ballots: readonly Ballot[]) => {
  if (row.reason === null) return null
  if (row.reason === 'vote') return {by: 'vote', ballots: [...ballots]}
  return {by: row.reason, ...row.reasonDetail}
}

const edgeOfRow = (row: EdgeRow, ballots: readonly Ballot[]): Edge | null => {
  if (row.rightKey === null) return null
  const [left, right] = edgeModels(row.kind)
  const found = EdgeSchema.safeParse({
    kind: row.kind,
    left: {model: left, key: row.leftKey},
    right: {model: right, key: row.rightKey},
    cardinality: row.cardinality,
    reason: readReason(row, ballots),
    confidence: row.confidence,
    margin: row.margin,
    pinned: row.pinned,
    moved: row.movedFrom === null || row.movedWhy === null ? null : {from: row.movedFrom, why: row.movedWhy},
  })
  if (!found.success)
    throw new Error(`${UNREADABLE_EDGE}: ${row.kind}|${row.leftKey}|${row.rightKey}: ${found.error.message}`)
  return found.data
}

const standingOfRow = (row: EdgeRow, edge: Edge | null, ballots: readonly Ballot[]): Standing | null => {
  if (row.state === 'orphan') return {state: 'orphan', tried: [...ballots]}
  if (edge === null) return null
  if (row.state === 'matched' || row.state === 'tentative') return {state: row.state, edge, runs: row.runs}
  return row.state === 'lost' ? {state: 'lost', was: edge, missing: row.missing} : null
}

const ballotOfRow = (row: BallotRow, kind: EdgeKind): Ballot => ({
  candidate: {model: edgeModels(kind)[1], key: row.candidateKey},
  score: {total: row.score, terms: row.terms},
  won: row.won,
})

export const mappingOfRows = (input: {
  readonly edges: readonly EdgeRow[]
  readonly ballots: readonly BallotRow[]
  readonly revision: number
  readonly fingerprints: Fingerprints | null
}): StoredMapping => {
  const cast = new Map<string, Ballot[]>()
  for (const row of input.ballots) {
    const node = `${row.kind}|${row.leftKey}`
    const held = cast.get(node)
    if (held === undefined) cast.set(node, [ballotOfRow(row, row.kind)])
    else held.push(ballotOfRow(row, row.kind))
  }
  const read = input.edges.map((row) => {
    const ballots = cast.get(`${row.kind}|${row.leftKey}`) ?? []
    const edge = edgeOfRow(row, ballots)
    return {row, edge, standing: standingOfRow(row, edge, ballots)}
  })
  const edges = read.flatMap(({row, edge}) =>
    edge !== null && (row.state === 'matched' || row.state === 'tentative') ? [edge] : [],
  )
  const standings = read.flatMap(({row, standing}): readonly StandingEntry[] =>
    standing === null ? [] : [{node: {model: edgeModels(row.kind)[0], key: row.leftKey}, standing}],
  )
  return StoredMappingSchema.parse({
    edges,
    standings,
    revision: input.revision,
    fingerprints: input.fingerprints,
  })
}
