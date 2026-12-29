import {z} from 'zod'
import {HintKindSchema, HintSchema} from '../hints/hint.js'
import {IntervalEdgeSchema} from '../page/intervals.js'
import {
  AnsweredSchema,
  BecauseSchema,
  DisplacedSchema,
  HonouredSchema,
  PairingBehindSchema,
  PicturedKindSchema,
  PlacedComponentSchema,
  PlacedKindSchema,
  RegisteredSchema,
  SawSchema,
  UnexplainedSaysSchema,
  type DesignRef,
  type ReadingGroup,
  type Unexplained,
} from '../tools/schemas.js'
import {EdgeKindSchema, EdgeRelationSchema, EdgeReasonSchema, type EdgeRelation} from './edge.js'
import {BandTestSchema, RefusedWhySchema, RevisionSchema} from './mapping.js'
import {AssetProducerSchema} from './shot.js'
import {StandsSchema} from './check.js'
import {RefSchema, type Model} from './ref.js'

const ReasonTagSchema = z.enum(EdgeReasonSchema.def.options.map((option) => option.shape.by.value))

const StandingStateSchema = z.enum(['matched', 'tentative', 'lost', 'orphan'])

const EDGE_COLUMNS = ['rightKey', 'rightObject', 'relation', 'confidence', 'margin'] as const

const holdsAWholeCover = (row: {coverId: string | null; coverLevel: number | null}) =>
  (row.coverId === null) === (row.coverLevel === null)

const coveredRowSaysHowItJoins = (row: {coverId: string | null; relation: EdgeRelation | null}) =>
  row.coverId === null || (row.relation !== null && row.relation !== 'equivalent')

type RefusalColumns = {
  refusedTests: readonly string[] | null
  refusedConfidence: number | null
  refusedMargin: number | null
}

const holdsAWholeRefusal = (row: RefusalColumns) =>
  (row.refusedTests === null) === (row.refusedConfidence === null) &&
  (row.refusedTests === null) === (row.refusedMargin === null)

const refusalStandsOnNoEdge = (row: RefusalColumns & {rightKey: string | null}) =>
  row.refusedTests === null || row.rightKey === null

const onlyAnOrphanSaysWhyItWasRefused = (row: {refusedWhy: string | null; state: string}) =>
  row.refusedWhy === null || row.state === 'orphan'

export const EdgeRowSchema = z
  .object({
    kind: EdgeKindSchema,
    leftObject: z.string().min(1),
    rightObject: z.string().min(1).nullable(),
    leftKey: z.string().min(1),
    rightKey: z.string().min(1).nullable(),
    state: StandingStateSchema,
    runs: z.number().int().nonnegative(),
    missing: z.number().int().nonnegative(),
    relation: EdgeRelationSchema.nullable(),
    confidence: z.number().nullable(),
    margin: z.number().nullable(),
    reason: ReasonTagSchema.optional(),
    reasonDetail: z.record(z.string().min(1), z.unknown()).nullish(),
    movedFrom: RefSchema.nullable(),
    movedWhy: EdgeReasonSchema.nullable(),
    coverId: z.string().min(1).nullable(),
    coverLevel: z.number().int().nonnegative().nullable(),
    refusedTests: z.array(BandTestSchema).min(1).readonly().nullable(),
    refusedConfidence: z.number().nullable(),
    refusedMargin: z.number().nullable(),
    refusedWhy: RefusedWhySchema.nullable(),
  })
  .refine(holdsAWholeCover, 'a row names its cover by an id and a level, or by neither')
  .refine(
    holdsAWholeRefusal,
    'a row that states which band test refused it states the confidence and the margin it was refused on, and one that states no test states neither',
  )
  .refine(
    refusalStandsOnNoEdge,
    'a reading the band refused belongs to a row that holds no edge, because the pair it priced was not accepted',
  )
  .refine(coveredRowSaysHowItJoins, 'a row decided inside a cover says how it joins, and that is never an equivalence')
  .refine(
    onlyAnOrphanSaysWhyItWasRefused,
    'only a row that holds no edge says why the solve refused the node, every other row holding the pair it decided',
  )
  .refine(
    (row) =>
      row.state === 'orphan'
        ? row.reason === undefined && row.reasonDetail !== null
        : row.reason !== undefined && row.reasonDetail !== undefined,
    'an orphan omits reason and any empty reasonDetail but keeps measured eccentricity, while a pair includes both fields even when reasonDetail is null',
  )
  .refine(
    (row) =>
      row.state === 'orphan'
        ? EDGE_COLUMNS.every((column) => row[column] === null)
        : EDGE_COLUMNS.every((column) => row[column] !== null),
    'an orphan row holds no edge, and every other row holds a whole one',
  )

export type EdgeRow = z.infer<typeof EdgeRowSchema>

const BallotRowSchema = z.object({
  kind: EdgeKindSchema,
  leftKey: z.string().min(1),
  candidateKey: z.string().min(1),
  score: z.number(),
  terms: z.record(z.string().min(1), z.number()),
  chosen: z.boolean(),
})

export type BallotRow = z.infer<typeof BallotRowSchema>

const StampedSchema = z.object({
  seq: z.number().int(),
  revision: RevisionSchema,
  at: z.number().int(),
})

const EdgeFactsSchema = EdgeRowSchema.safeExtend(StampedSchema.shape)

export type EdgeFacts = z.infer<typeof EdgeFactsSchema>

export const BallotFactsSchema = BallotRowSchema.extend(StampedSchema.shape)

export type BallotFacts = z.infer<typeof BallotFactsSchema>

const CulledRowSchema = z.object({
  kind: EdgeKindSchema,
  leftKey: z.string().min(1),
  candidateKey: z.string().min(1),
  promise: z.number(),
  terms: z.record(z.string().min(1), z.number()),
  rank: z.number().int().positive(),
  cutoff: z.number(),
  kept: z.number().int().nonnegative(),
  considered: z.number().int().nonnegative(),
  dropped: z.number().int().nonnegative(),
})

const CulledFactsSchema = CulledRowSchema.extend(StampedSchema.shape)

export type CulledFacts = z.infer<typeof CulledFactsSchema>

export const StoredRunSchema = z.object({
  id: z.number().int(),
  revision: RevisionSchema,
  at: z.number().int(),
  observation: z.string().min(1),
  route: z.string().min(1),
  designFile: z.string().min(1),
  designNode: z.string().min(1),
  designHash: z.string().min(1),
  pageHash: z.string().min(1),
  strategyNearness: z.string().min(1),
  strategyAssignment: z.string().min(1),
  strategyText: z.string().min(1),
  strategyStructure: z.string().min(1),
  strategyNaming: z.string().min(1),
  channelOrder: z.string().min(1),
  alignmentPx: z.number(),
  placementPercentOfSeparation: z.string().min(1),
  lengthPx: z.number(),
  angleDegrees: z.number(),
  areaOverlapPercent: z.string().min(1),
  flatAreaDeltaE2000: z.number(),
  provisionalTextAndEdgeDeltaE2000: z.number(),
  boundNotationDeltaE2000: z.number(),
  groupingWinsByRatio: z.string().min(1),
  outrankedBy: z.string().min(1),
  pairingNearestRatio: z.number(),
  missingCost: z.number(),
  extraCost: z.number(),
  wrapperOpenCost: z.number(),
  wrapperExtendCost: z.number(),
  reportWhenExpectedByChanceBelow: z.number(),
  bandIncumbent: z.number(),
  bandMargin: z.number(),
  bandConfidence: z.number(),
  bandScored: z.number(),
  bandMint: z.number().int(),
  bandRetire: z.number().int(),
  pairsMatched: z.number().int().nonnegative(),
  pairsTentative: z.number().int().nonnegative(),
  pairsLost: z.number().int().nonnegative(),
  pairsOrphaned: z.number().int().nonnegative(),
  deltasReported: z.number().int().nonnegative().nullable(),
  deltasHonoured: z.number().int().nonnegative().nullable(),
  deltasViolated: z.number().int().nonnegative().nullable(),
  deltasAdvisory: z.number().int().nonnegative().nullable(),
  scoredUnpaired: z.number().int().nonnegative().nullable(),
  designMs: z.number().int(),
  measureMs: z.number().int(),
  pairMs: z.number().int(),
  totalMs: z.number().int(),
  traceId: z.string().min(1).nullable(),
  widthProbes: z.number().int().positive().nullable(),
  checkout: z.string().min(1).nullable(),
  branch: z.string().min(1).nullable(),
  head: z.string().min(1).nullable(),
  dirty: z.boolean().nullable(),
  treeUnread: z.string().min(1).nullable(),
  codeVersion: z.string().min(1).nullable(),
  codeCommit: z.string().min(1).nullable(),
  codeDirty: z.boolean().nullable(),
  codeUnread: z.string().min(1).nullable(),
  ballotsReclaimed: z.number().int().nonnegative().nullable(),
  observationsReclaimed: z.number().int().nonnegative().nullable(),
})

export type StoredRun = z.infer<typeof StoredRunSchema>

export type StoredFrame = {readonly design: DesignRef; readonly width: number}

export type MappingTarget = {readonly route: string; readonly design: DesignRef}

const BoxlessSchema = z.enum(['dom-of-the-same-key', 'no-single-box', 'unread'])

export type Boxless = z.infer<typeof BoxlessSchema>

const BOXLESS: Readonly<Record<Model, Boxless>> = {
  com: 'dom-of-the-same-key',
  cssom: 'dom-of-the-same-key',
  src: 'no-single-box',
  dom: 'unread',
  fom: 'unread',
}

export const boxlessBecause = (input: {readonly model: Model; readonly boxed: boolean}): Boxless | null =>
  input.boxed ? null : BOXLESS[input.model]

export const ObservationFactsSchema = z.object({
  object: z.string().min(1),
  key: z.string().min(1),
  model: RefSchema.shape.model,
  revision: RevisionSchema,
  observation: z.string().min(1),
  width: z.number().int().nonnegative(),
  widthFrom: z.number().int().nonnegative(),
  widthTo: z.number().int().nonnegative(),
  widthFromEdge: IntervalEdgeSchema,
  widthToEdge: IntervalEdgeSchema,
  parentKey: z.string().min(1).nullable(),
  name: z.string().nullable(),
  boxX: z.number().nullable(),
  boxY: z.number().nullable(),
  boxW: z.number().nullable(),
  boxH: z.number().nullable(),
  boxless: BoxlessSchema.nullable(),
  text: z.string().nullable(),
  fingerprint: z.string().min(1).nullable(),
  unitKey: z.string().min(1).nullable(),
  at: z.number().int(),
})

export type ObservationFacts = z.infer<typeof ObservationFactsSchema>

const AssetRoleSchema = z.enum(['page', 'design', 'difference', 'drawn'])

export type AssetRole = z.infer<typeof AssetRoleSchema>

export const AssetFactsSchema = z.object({
  seq: z.number().int(),
  digest: z.string().min(1),
  role: AssetRoleSchema,
  producer: AssetProducerSchema,
  revision: RevisionSchema.nullable(),
  region: z.string().min(1).nullable(),
  picturedNode: z.string().min(1).nullable(),
  file: z.string().min(1).nullable(),
  node: z.string().min(1).nullable(),
  render: z.string().min(1).nullable(),
  scale: z.number().nullable(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  reclaimed: z.number().int().nullable(),
  at: z.number().int(),
})

export type AssetFacts = z.infer<typeof AssetFactsSchema>

const CropColumns = ['pageDigest', 'designDigest', 'differenceDigest'] as const

type ReadCrops = {
  pictured: z.infer<typeof PicturedKindSchema>
  pageDigest: string | null
  designDigest: string | null
  differenceDigest: string | null
}

const cropsMatchWhatWasPictured = (row: ReadCrops) => {
  if (row.pictured === 'unread') return CropColumns.every((column) => row[column] === null)
  const sides = row.pageDigest !== null && row.designDigest !== null
  return row.pictured === 'crops' ? sides && row.differenceDigest !== null : sides && row.differenceDigest === null
}

const CROPS_MATCH_WHAT_WAS_PICTURED =
  'a row that pictured crops names all three digests, one that pictured sides names the two it cut and no difference, and one that pictured nothing names none'

type PlacedAtColumns = {
  placed: z.infer<typeof PlacedKindSchema>
  sourceFile: string | null
  sourceLine: number | null
  sourceColumn: number | null
}

const placeMatchesWhatWasPlaced = (row: PlacedAtColumns) =>
  (row.placed === 'source') === (row.sourceFile !== null) &&
  (row.sourceFile === null) === (row.sourceLine === null) &&
  (row.sourceFile === null) === (row.sourceColumn === null)

const PLACE_MATCHES_WHAT_WAS_PLACED =
  'a row placed in source names the file, the line and the column it was placed at, and a row placed any other way names none of the three'

const placeColumns = {
  placed: PlacedKindSchema,
  sourceFile: z.string().min(1).nullable(),
  sourceLine: z.number().int().positive().nullable(),
  sourceColumn: z.number().int().nonnegative().nullable(),
  component: PlacedComponentSchema.nullable(),
}

const cropColumns = {
  pictured: PicturedKindSchema,
  pageDigest: z.string().min(1).nullable(),
  designDigest: z.string().min(1).nullable(),
  differenceDigest: z.string().min(1).nullable(),
}

const answerMatchesWhatWasAnswered = (row: {
  answered: z.infer<typeof AnsweredSchema>
  verdict: z.infer<typeof HonouredSchema> | null
  because: z.infer<typeof BecauseSchema> | null
  stands: z.infer<typeof StandsSchema> | null
}) =>
  row.answered === 'scored'
    ? row.verdict !== null && row.stands !== null && row.because === null
    : row.verdict === null && row.stands === null && row.because !== null

const ANSWER_MATCHES_WHAT_WAS_ANSWERED =
  'a finding the check scored carries the verdict and the doubt that reading stands on and no reason it is absent, and a finding it did not score carries the reason it is absent instead'

export const FindingFactsSchema = z
  .object({
    seq: z.number().int(),
    revision: RevisionSchema,
    at: z.number().int(),
    region: z.string().min(1),
    statement: z.string().min(1),
    cause: z.string().min(1),
    kind: HintKindSchema,
    states: z.record(z.string(), z.unknown()),
    hint: HintSchema,
    statedKey: z.string().min(1),
    designKey: z.string().min(1),
    pageKey: z.string().min(1).nullable(),
    widthFrom: z.number().int().positive(),
    widthTo: z.number().int().positive(),
    widthFromEdge: IntervalEdgeSchema,
    widthToEdge: IntervalEdgeSchema,
    widths: z.array(z.number().int().nonnegative()).min(1).readonly(),
    answered: AnsweredSchema,
    verdict: HonouredSchema.nullable(),
    because: BecauseSchema.nullable(),
    stands: StandsSchema.nullable(),
    observed: z.string().nullable(),
    displaced: DisplacedSchema.nullable(),
    pairing: PairingBehindSchema,
    pageConfidence: z.number().nullable(),
    pageMargin: z.number().nullable(),
    saw: SawSchema,
    ...placeColumns,
    ...cropColumns,
  })
  .refine(answerMatchesWhatWasAnswered, ANSWER_MATCHES_WHAT_WAS_ANSWERED)
  .refine(placeMatchesWhatWasPlaced, PLACE_MATCHES_WHAT_WAS_PLACED)
  .refine(cropsMatchWhatWasPictured, CROPS_MATCH_WHAT_WAS_PICTURED)

export type FindingFacts = z.infer<typeof FindingFactsSchema>

const UnexplainedFactsSchema = z
  .object({
    seq: z.number().int(),
    revision: RevisionSchema,
    at: z.number().int(),
    region: z.string().min(1),
    says: UnexplainedSaysSchema,
    why: z.string().min(1),
    designKey: z.string().min(1).nullable(),
    pageKey: z.string().min(1).nullable(),
    boxX: z.number(),
    boxY: z.number(),
    boxW: z.number(),
    boxH: z.number(),
    pixels: z.number().int().nonnegative(),
    differing: z.number().int().nonnegative(),
    registered: RegisteredSchema.nullable(),
    expectedByChance: z.number(),
    ...placeColumns,
    ...cropColumns,
  })
  .refine(placeMatchesWhatWasPlaced, PLACE_MATCHES_WHAT_WAS_PLACED)
  .refine(cropsMatchWhatWasPictured, CROPS_MATCH_WHAT_WAS_PICTURED)

export type UnexplainedFacts = z.infer<typeof UnexplainedFactsSchema>

export const StoredRowSchemas = {
  edges: EdgeFactsSchema,
  ballots: BallotFactsSchema,
  culled: CulledFactsSchema,
  runs: StoredRunSchema,
  observations: ObservationFactsSchema,
  assets: AssetFactsSchema,
  findings: FindingFactsSchema,
  unexplained: UnexplainedFactsSchema,
}

export const OrderSchema = z.object({field: z.string().min(1), dir: z.enum(['asc', 'desc'])})

export type Order = z.infer<typeof OrderSchema>

const QuerySchema = z.object({
  where: z.string().optional(),
  grep: z.string().optional(),
  since: z.number().int().optional(),
  until: z.number().int().optional(),
  sort: z.array(OrderSchema).optional(),
  limit: z.number().int().positive().optional(),
  cursor: z.string().optional(),
  revision: RevisionSchema.optional(),
  width: z.number().int().nonnegative().optional(),
})

export type Query = z.infer<typeof QuerySchema>

export const UnevaluableSchema = z.object({rows: z.number().int().positive(), reason: z.string().min(1)})

export type Unevaluable = z.infer<typeof UnevaluableSchema>

export const NOTHING_UNEVALUABLE: readonly Unevaluable[] = []

export type Page<Row> = {
  readonly results: readonly Row[]
  readonly total: number
  readonly next: string | null
  readonly unevaluable: readonly Unevaluable[]
}

const BandedSchema = z.object({
  from: z.number().nullable(),
  to: z.number().nullable(),
  pairs: z.number().int().nonnegative(),
  matched: z.number().int().nonnegative(),
  ballots: z.number().int().nonnegative(),
  share: z.number(),
})

export type Banded = z.infer<typeof BandedSchema>

const ChangeSchema = z.object({
  node: RefSchema,
  was: EdgeFactsSchema.nullable(),
  now: EdgeFactsSchema.nullable(),
})

export type Change = z.infer<typeof ChangeSchema>

const DEFAULT_LIMIT = 100

const sortable = (value: unknown): string | number => {
  if (typeof value === 'number') return value
  if (value === null || value === undefined) return ''
  return typeof value === 'string' ? value : JSON.stringify(value)
}

const compare = (one: unknown, other: unknown): number => {
  const first = sortable(one)
  const second = sortable(other)
  if (first === second) return 0
  return first < second ? -1 : 1
}

const BY_SEQ: readonly Order[] = [{field: 'seq', dir: 'asc'}]

const everyColumn = (row: Readonly<Record<string, unknown>>): string => JSON.stringify(row)

export const ordered = <Row extends Readonly<Record<string, unknown>>>(
  rows: readonly Row[],
  order: readonly Order[] | undefined,
): readonly Row[] => {
  const fields = order === undefined || order.length === 0 ? BY_SEQ : order
  return rows
    .map((row) => ({row, columns: everyColumn(row)}))
    .toSorted((one, other) => {
      for (const each of fields) {
        const side = compare(one.row[each.field], other.row[each.field])
        if (side !== 0) return each.dir === 'asc' ? side : -side
      }
      return compare(one.columns, other.columns)
    })
    .map((held) => held.row)
}

export const paged = <Row>(input: {
  readonly results: readonly Row[]
  readonly limit: number | undefined
  readonly cursor: string | undefined
  readonly unevaluable: readonly Unevaluable[]
}): Page<Row> => {
  const {results} = input
  const start = input.cursor === undefined ? 0 : Math.max(0, Number.parseInt(input.cursor, 10) || 0)
  const end = start + (input.limit ?? DEFAULT_LIMIT)
  return {
    results: results.slice(start, end),
    total: results.length,
    next: end < results.length ? String(end) : null,
    unevaluable: input.unevaluable,
  }
}

export type Concluded = {
  readonly readings: readonly ReadingGroup[]
  readonly unexplained: readonly Unexplained[]
}
