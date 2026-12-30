import type {Model, Ref} from '../model/ref.js'
import type {BallotRow, EdgeRow} from '../model/row.js'
import {objectId, type ObjectTarget} from './objects.js'
import {
  type Ballot,
  type Edge,
  type EdgeKind,
  edgeModels,
  type EdgeReason,
  EdgeSchema,
  SOLVED_KIND,
} from '../model/edge.js'
import {
  ContestedBySchema,
  countPrints,
  type Fingerprints,
  type Mapping,
  RefusalPricesSchema,
  type Revision,
  RevisionSchema,
  seenAt,
  type Standing,
  type StandingAt,
  type StandingEntry,
  standsAt,
  type StoredMapping,
  type Unseparated,
} from '../model/mapping.js'

const standsOn = (standing: Standing): Edge | null => {
  if (standing.state === 'matched' || standing.state === 'tentative') return standing.edge
  return standing.state === 'lost' ? standing.was : null
}

export type EdgeWrite = EdgeRow & {readonly ballots: readonly Ballot[]}

const NO_BALLOTS: readonly Ballot[] = []

const nodeAt = (at: StandingAt): string => `${at.kind}|${at.left.model}:${at.left.key}`

const BALLOTS_OF_REASON: Readonly<Record<EdgeReason['by'], boolean>> = {
  stamp: false,
  cascade: false,
  vote: true,
  name: false,
  carried: false,
  declared: false,
  residue: true,
}

const carriesBallots = (edge: Edge | null): boolean => edge !== null && BALLOTS_OF_REASON[edge.reason.by]

const votedFor = (standing: Standing, edge: Edge | null): boolean =>
  (standing.state === 'matched' || standing.state === 'tentative') && carriesBallots(edge)

const votedNodes = (mapping: Mapping): ReadonlySet<string> => {
  const voted = new Set<string>()
  for (const entry of mapping.standings)
    if (votedFor(entry.standing, standsOn(entry.standing))) voted.add(nodeAt(entry.at))
  return voted
}

const readBallots = (input: {
  readonly at: StandingAt
  readonly standing: Standing
  readonly edge: Edge | null
  readonly voted: ReadonlySet<string>
}): readonly Ballot[] => {
  if (input.standing.state === 'orphan') return input.voted.has(nodeAt(input.at)) ? NO_BALLOTS : input.standing.tried
  if (input.standing.state === 'lost') return NO_BALLOTS
  const {edge} = input
  if (edge === null) return NO_BALLOTS
  return edge.reason.by === 'vote' || edge.reason.by === 'residue' ? edge.reason.ballots : NO_BALLOTS
}

const DETAIL_OF_REASON: Readonly<Record<EdgeReason['by'], boolean>> = {
  stamp: false,
  cascade: false,
  vote: false,
  name: true,
  carried: true,
  declared: false,
  residue: false,
}

const readDetail = (reason: EdgeReason): Readonly<Record<string, unknown>> | null => {
  if (!DETAIL_OF_REASON[reason.by]) return null
  const {by: _tag, ...rest} = reason
  return rest
}

const orphanDetail = (standing: Extract<Standing, {state: 'orphan'}>) => {
  if (standing.contestedBy !== undefined) return {contestedBy: standing.contestedBy}
  return standing.prices === undefined ? null : {prices: standing.prices}
}

const readReasonDetail = (standing: Standing, edge: Edge | null) => {
  const eccentricity = standing.state === 'orphan' ? standing.eccentricity : edge?.eccentricity
  const detail = edge === null ? null : readDetail(edge.reason)
  const facts = standing.state === 'orphan' ? orphanDetail(standing) : detail
  const measured = eccentricity === undefined ? facts : {...facts, eccentricity}
  return standing.state === 'lost' && standing.lastPairedRevision !== undefined
    ? {...measured, lastPairedRevision: standing.lastPairedRevision}
    : measured
}

export const reasonColumns = (reason: EdgeReason['by'] | null, reasonDetail: EdgeRow['reasonDetail']) => {
  if (reason !== null) return {reason, reasonDetail}
  return reasonDetail === null ? {} : {reasonDetail}
}

const NO_REFUSAL = {refusedTests: null, refusedConfidence: null, refusedMargin: null}

const refusalColumns = (standing: Standing) => {
  const unseparated = standing.state === 'orphan' ? standing.unseparated : null
  if (unseparated === null) return NO_REFUSAL
  return {
    refusedTests: unseparated.failed,
    refusedConfidence: unseparated.confidence,
    refusedMargin: unseparated.margin,
  }
}

const refusalOfRow = (row: EdgeRow): Unseparated | null =>
  row.refusedTests === null || row.refusedConfidence === null || row.refusedMargin === null
    ? null
    : {failed: row.refusedTests, confidence: row.refusedConfidence, margin: row.refusedMargin}

const NO_EDGE = {
  rightObject: null,
  rightKey: null,
  relation: null,
  confidence: null,
  margin: null,
  movedFrom: null,
  movedWhy: null,
  coverId: null,
  coverLevel: null,
}

const edgeColumns = (edge: Edge | null, target: ObjectTarget) =>
  edge === null
    ? NO_EDGE
    : {
        rightObject: objectId({target, model: edge.right.model, key: edge.right.key}),
        rightKey: edge.right.key,
        relation: edge.relation,
        confidence: edge.confidence,
        margin: edge.margin,
        movedFrom: edge.moved === null ? null : edge.moved.from,
        movedWhy: edge.moved === null ? null : edge.moved.why,
        coverId: edge.cover?.id ?? null,
        coverLevel: edge.cover?.level ?? null,
      }

const MISPLACED_STANDING = 'a standing is held at the edge it stands for, and this one names another'

const UNSTANDING =
  'an edge in a mapping carries no standing at its own triple, and the table keeps one row per standing'

const UNWRITABLE_EDGE =
  'a mapping writes the edge of every standing it holds, and this one does not fit the edge contract'

const TWICE_STOOD = 'the table keeps one row per standing, and this mapping holds two standings at one place'

export const rowsOfMapping = (mapping: Mapping, target: ObjectTarget): readonly EdgeWrite[] => {
  const voted = votedNodes(mapping)
  const rows = mapping.standings.map((entry): EdgeWrite => {
    const edge = standsOn(entry.standing)
    if (edge !== null && standsAt(entry.at) !== standsAt(edge)) throw new Error(MISPLACED_STANDING)
    return {
      kind: entry.at.kind,
      leftObject: objectId({target, model: entry.at.left.model, key: entry.at.left.key}),
      leftKey: entry.at.left.key,
      state: entry.standing.state,
      runs: entry.standing.state === 'matched' || entry.standing.state === 'tentative' ? entry.standing.runs : 0,
      missing: entry.standing.state === 'lost' ? entry.standing.missing : 0,
      ...edgeColumns(edge, target),
      ...reasonColumns(edge?.reason.by ?? null, readReasonDetail(entry.standing, edge)),
      refusedWhy: entry.standing.state === 'orphan' ? entry.standing.why : null,
      ...refusalColumns(entry.standing),
      ballots: readBallots({at: entry.at, standing: entry.standing, edge, voted}),
    }
  })
  const held = new Set<string>()
  for (const entry of mapping.standings) {
    const at = standsAt(entry.at)
    if (held.has(at)) throw new Error(`${TWICE_STOOD}: ${at}`)
    held.add(at)
    const edge = standsOn(entry.standing)
    if (edge === null) continue
    const fits = EdgeSchema.safeParse(edge)
    if (!fits.success)
      throw new Error(`${UNWRITABLE_EDGE}: ${edge.kind}|${edge.left.key}|${edge.right.key}: ${fits.error.message}`)
  }
  if (mapping.edges.some((edge) => !held.has(standsAt(edge)))) throw new Error(UNSTANDING)
  return rows
}

export type SeenPrint = {readonly fingerprint: string | null; readonly appearance: string | null}

const standsOnRow = (row: EdgeRow): row is EdgeRow & {readonly rightKey: string} =>
  row.rightKey !== null && (row.state === 'matched' || row.state === 'tentative')

export const carriedFingerprints = (input: {
  readonly edges: readonly EdgeRow[]
  readonly prints: Readonly<Record<string, SeenPrint>>
}): Fingerprints | null => {
  const [leftModel, rightModel] = edgeModels(SOLVED_KIND)
  const solved = input.edges.filter((row) => row.kind === SOLVED_KIND)
  const printAt = (model: Model, key: string): SeenPrint | undefined => input.prints[seenAt({model, key})]
  const leftKeys = [...new Set(solved.map((row) => row.leftKey))]
  const rightKeys = [...new Set(solved.flatMap((row) => (standsOnRow(row) ? [row.rightKey] : [])))]
  const paired = [
    ...leftKeys.map((key) => printAt(leftModel, key)?.fingerprint ?? null),
    ...rightKeys.map((key) => printAt(rightModel, key)?.fingerprint ?? null),
  ]
  if (paired.some((print) => print === null)) return null
  const painted = rightKeys.flatMap((key) => {
    const print = printAt(rightModel, key)?.appearance ?? null
    return print === null ? [] : [print]
  })
  return countPrints([...paired, ...painted])
}

const readReason = (row: EdgeRow, ballots: readonly Ballot[]) => {
  if (row.reason === undefined) return null
  if (row.reason === 'vote' || row.reason === 'residue') return {by: row.reason, ballots: [...ballots]}
  return {by: row.reason, ...row.reasonDetail}
}

const coverOfRow = (row: EdgeRow) =>
  row.coverId === null || row.coverLevel === null ? {} : {cover: {id: row.coverId, level: row.coverLevel}}

const edgeOfRow = (row: EdgeRow, ballots: readonly Ballot[]): Edge | null => {
  if (row.rightKey === null) return null
  const [left, right] = edgeModels(row.kind)
  const found = EdgeSchema.safeParse({
    kind: row.kind,
    left: {model: left, key: row.leftKey},
    right: {model: right, key: row.rightKey},
    relation: row.relation,
    reason: readReason(row, ballots),
    confidence: row.confidence,
    margin: row.margin,
    eccentricity: row.reasonDetail?.eccentricity,
    moved: row.movedFrom === null || row.movedWhy === null ? null : {from: row.movedFrom, why: row.movedWhy},
    ...coverOfRow(row),
  })
  return found.success ? found.data : null
}

const lostOfRow = (row: EdgeRow, was: Edge): Standing | null => {
  if (row.state !== 'lost') return null
  const lastPairedRevision = RevisionSchema.optional().parse(row.reasonDetail?.lastPairedRevision)
  return {state: 'lost', was, missing: row.missing, lastPairedRevision}
}

const standingOfRow = (row: EdgeRow, edge: Edge | null, ballots: readonly Ballot[]): Standing | null => {
  if (row.state === 'orphan') {
    const eccentricity = row.reasonDetail?.eccentricity
    return {
      state: 'orphan',
      tried: [...ballots],
      eccentricity: typeof eccentricity === 'number' ? eccentricity : undefined,
      unseparated: refusalOfRow(row),
      why: row.refusedWhy,
      contestedBy: ContestedBySchema.optional().parse(row.reasonDetail?.contestedBy),
      prices: RefusalPricesSchema.optional().parse(row.reasonDetail?.prices),
    }
  }
  if (edge === null) return null
  if (row.state === 'matched' || row.state === 'tentative') return {state: row.state, edge, runs: row.runs}
  return lostOfRow(row, edge)
}

const ballotOfRow = (row: BallotRow, kind: EdgeKind): Ballot => ({
  candidate: {model: edgeModels(kind)[1], key: row.candidateKey},
  score: {total: row.score, terms: row.terms},
  chosen: row.chosen,
})

const standingAtOfRow = (row: EdgeRow): StandingAt => {
  const [left, right] = edgeModels(row.kind)
  const partner: Ref | null = row.rightKey === null ? null : {model: right, key: row.rightKey}
  return {kind: row.kind, left: {model: left, key: row.leftKey}, right: partner}
}

export const mappingOfRows = (input: {
  readonly edges: readonly EdgeRow[]
  readonly ballots: readonly BallotRow[]
  readonly revision: Revision
  readonly fingerprints: Fingerprints | null
}): StoredMapping => {
  const cast = new Map<string, Ballot[]>()
  for (const row of input.ballots) {
    const node = `${row.kind}|${row.leftKey}`
    const held = cast.get(node)
    if (held === undefined) cast.set(node, [ballotOfRow(row, row.kind)])
    else held.push(ballotOfRow(row, row.kind))
  }
  const voted = new Set(
    input.edges.flatMap((row) =>
      (row.state === 'matched' || row.state === 'tentative') && row.reason === 'vote'
        ? [`${row.kind}|${row.leftKey}`]
        : [],
    ),
  )
  const read = input.edges.map((row) => {
    const node = `${row.kind}|${row.leftKey}`
    const own = row.state === 'lost' || (row.state === 'orphan' && voted.has(node)) ? NO_BALLOTS : cast.get(node)
    const ballots = own ?? []
    const edge = edgeOfRow(row, ballots)
    return {row, edge, standing: standingOfRow(row, edge, ballots)}
  })
  const edges = read.flatMap(({row, edge}) =>
    edge !== null && (row.state === 'matched' || row.state === 'tentative') ? [edge] : [],
  )
  const standings = read.flatMap(({row, standing}): readonly StandingEntry[] =>
    standing === null ? [] : [{at: standingAtOfRow(row), standing}],
  )
  return {edges, standings, revision: input.revision, fingerprints: input.fingerprints}
}
