import {EdgeSchema, type Ballot, type Edge} from '../model/edge.js'
import {
  StoredMappingSchema,
  type Mapping,
  type Standing,
  type StandingEntry,
  type StoredMapping,
} from '../model/mapping.js'
import type {BallotRow, EdgeRow} from '../model/row.js'
import type {Ref} from '../model/ref.js'

const address = (ref: Ref) => `${ref.model}:${ref.key}`

const readSides = (edge: Edge) => `${address(edge.left)}|${address(edge.right)}`

const standsOn = (standing: Standing): Edge | null => {
  if (standing.state === 'matched' || standing.state === 'tentative') return standing.edge
  return standing.state === 'lost' ? standing.was : null
}

export type EdgeWrite = EdgeRow & {readonly ballots: readonly Ballot[]}

const readBallots = (standing: Standing, edge: Edge | null): readonly Ballot[] => {
  if (standing.state === 'orphan') return standing.tried
  return edge !== null && edge.reason.by === 'vote' ? edge.reason.ballots : []
}

const withoutBallots = (edge: Edge): Edge =>
  edge.reason.by === 'vote' ? {...edge, reason: {by: 'vote', ballots: []}} : edge

const NO_EDGE = {
  kind: null,
  rightModel: null,
  rightKey: null,
  cardinality: null,
  confidence: null,
  margin: null,
  pinned: null,
  reason: null,
  moved: null,
}

const edgeColumns = (edge: Edge | null) =>
  edge === null
    ? NO_EDGE
    : {
        kind: edge.kind,
        rightModel: edge.right.model,
        rightKey: edge.right.key,
        cardinality: edge.cardinality,
        confidence: edge.confidence,
        margin: edge.margin,
        pinned: edge.pinned,
        reason: withoutBallots(edge).reason,
        moved: edge.moved,
      }

const MISPLACED_STANDING = 'a standing is held at the node its edge leaves, and this one is not'

export const rowsOfMapping = (mapping: Mapping): readonly EdgeWrite[] => {
  const listed = new Set(mapping.edges.map(readSides))
  const standings = mapping.standings.map((entry): EdgeWrite => {
    const edge = standsOn(entry.standing)
    if (edge !== null && address(edge.left) !== address(entry.node)) throw new Error(MISPLACED_STANDING)
    return {
      nodeModel: entry.node.model,
      nodeKey: entry.node.key,
      state: entry.standing.state,
      runs: entry.standing.state === 'matched' || entry.standing.state === 'tentative' ? entry.standing.runs : 0,
      missing: entry.standing.state === 'lost' ? entry.standing.missing : 0,
      listed: edge !== null && listed.has(readSides(edge)),
      ...edgeColumns(edge),
      ballots: readBallots(entry.standing, edge),
    }
  })
  const held = new Set(
    standings.flatMap((row) =>
      row.rightKey === null ? [] : [`${row.nodeModel}:${row.nodeKey}|${row.rightModel}:${row.rightKey}`],
    ),
  )
  const bare = mapping.edges.flatMap((edge): readonly EdgeWrite[] =>
    held.has(readSides(edge))
      ? []
      : [
          {
            nodeModel: edge.left.model,
            nodeKey: edge.left.key,
            state: null,
            runs: 0,
            missing: 0,
            listed: true,
            ...edgeColumns(edge),
            ballots: edge.reason.by === 'vote' ? edge.reason.ballots : [],
          },
        ],
  )
  return [...standings, ...bare]
}

const edgeOfRow = (row: EdgeRow, ballots: readonly Ballot[]): Edge | null => {
  const found = EdgeSchema.safeParse({
    kind: row.kind,
    left: {model: row.nodeModel, key: row.nodeKey},
    right: {model: row.rightModel, key: row.rightKey},
    cardinality: row.cardinality,
    reason: row.reason?.by === 'vote' ? {by: 'vote', ballots: [...ballots]} : row.reason,
    confidence: row.confidence,
    margin: row.margin,
    pinned: row.pinned,
    moved: row.moved,
  })
  return found.success ? found.data : null
}

const standingOfRow = (row: EdgeRow, edge: Edge | null, ballots: readonly Ballot[]): Standing | null => {
  if (row.state === 'orphan') return {state: 'orphan', tried: [...ballots]}
  if (edge === null) return null
  if (row.state === 'matched' || row.state === 'tentative') return {state: row.state, edge, runs: row.runs}
  return row.state === 'lost' ? {state: 'lost', was: edge, missing: row.missing} : null
}

const ballotOfRow = (row: BallotRow): Ballot => ({
  candidate: {model: row.candidateModel, key: row.candidateKey},
  score: {total: row.total, terms: row.terms},
  won: row.won,
})

export const mappingOfRows = (input: {
  readonly edges: readonly EdgeRow[]
  readonly ballots: readonly BallotRow[]
  readonly revision: number
}): StoredMapping => {
  const cast = new Map<string, Ballot[]>()
  for (const row of input.ballots) {
    const node = `${row.nodeModel}:${row.nodeKey}`
    const held = cast.get(node)
    if (held === undefined) cast.set(node, [ballotOfRow(row)])
    else held.push(ballotOfRow(row))
  }
  const read = input.edges.map((row) => {
    const ballots = cast.get(`${row.nodeModel}:${row.nodeKey}`) ?? []
    const edge = edgeOfRow(row, ballots)
    return {row, edge, standing: standingOfRow(row, edge, ballots)}
  })
  const edges = read.flatMap(({row, edge}) => (row.listed && edge !== null ? [edge] : []))
  const standings = read.flatMap(({row, standing}): readonly StandingEntry[] =>
    standing === null ? [] : [{node: {model: row.nodeModel, key: row.nodeKey}, standing}],
  )
  return StoredMappingSchema.parse({edges, standings, revision: input.revision})
}
