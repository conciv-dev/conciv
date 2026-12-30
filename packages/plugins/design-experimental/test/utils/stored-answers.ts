import {z} from 'zod'
import {HintSchema} from '../../src/hints/hint.js'
import {readQuality} from '../../src/check/pairing-quality.js'
import {mintFingerprint} from '../../src/model/fingerprint.js'
import {statedByTheDesign} from '../../src/tools/departures.js'
import {mappingOfRows, reasonColumns} from '../../src/store/rows.js'
import {COVER_ANCHOR, EdgeKindSchema, EdgeRelationSchema, ReasonTagSchema, SOLVED_KIND} from '../../src/model/edge.js'
import {BandTestSchema, mappingOfKind, readUnpaired, RefusedWhySchema, reviveMapping} from '../../src/model/mapping.js'

const StoredRunSchema = z.strictObject({
  revision: z.number().int(),
  target: z.number().int(),
  pairsMatched: z.number().int(),
  pairsTentative: z.number().int(),
  pairsLost: z.number().int(),
  pairsOrphaned: z.number().int(),
  deltasReported: z.number().int().nullable(),
  deltasHonoured: z.number().int().nullable(),
  deltasViolated: z.number().int().nullable(),
  deltasAdvisory: z.number().int().nullable(),
})

const StoredEdgeSchema = z.strictObject({
  revision: z.number().int(),
  kind: EdgeKindSchema,
  leftKey: z.string().min(1),
  rightKey: z.string().min(1).nullable(),
  state: z.enum(['matched', 'tentative', 'lost', 'orphan']),
  runs: z.number().int().nonnegative(),
  missing: z.number().int().nonnegative(),
  relation: EdgeRelationSchema.nullable(),
  confidence: z.number().nullable(),
  margin: z.number().nullable(),
  reason: ReasonTagSchema.nullable(),
  reasonDetail: z.record(z.string().min(1), z.unknown()).nullable(),
  coverId: z.string().min(1).nullable(),
  coverLevel: z.number().int().nonnegative().nullable(),
  refusedTests: z.array(BandTestSchema).min(1).readonly().nullable(),
  refusedConfidence: z.number().nullable(),
  refusedMargin: z.number().nullable(),
  refusedWhy: RefusedWhySchema.nullable(),
})

const StoredFindingSchema = z.strictObject({
  revision: z.number().int(),
  region: z.string().min(1),
  kind: z.string().min(1),
  statement: z.string().min(1),
  cause: z.string().min(1),
  states: z.record(z.string(), z.unknown()),
  hint: z.looseObject({kind: z.string().min(1)}),
  statedKey: z.string().min(1),
  designKey: z.string().min(1),
  pageKey: z.string().nullable(),
  widthFrom: z.number().int(),
  widthTo: z.number().int(),
  widths: z.array(z.number()).readonly(),
  answered: z.enum(['scored', 'absent']),
  verdict: z.string().nullable(),
  because: z.string().nullable(),
  stands: z.string().nullable(),
  observed: z.string().nullable(),
  pageConfidence: z.number().nullable(),
  pageMargin: z.number().nullable(),
  pairing: z.strictObject({
    page: z.object({confidence: z.number(), margin: z.number()}).loose().nullable(),
  }),
  pictured: z.enum(['crops', 'sides', 'unread']),
  pageDigest: z.string().nullable(),
  designDigest: z.string().nullable(),
  differenceDigest: z.string().nullable(),
})

const StoredUnexplainedSchema = z.strictObject({
  revision: z.number().int(),
  region: z.string().min(1),
  says: z.string().min(1),
  designKey: z.string().nullable(),
  pageKey: z.string().nullable(),
  boxX: z.number(),
  boxY: z.number(),
  boxW: z.number(),
  boxH: z.number(),
  pixels: z.number().int(),
  differing: z.number().int(),
  expectedByChance: z.number(),
})

const NamesARevisionSchema = z.strictObject({revision: z.number().int()})

export const StoredAnswersSchema = z.strictObject({
  cutoff: z.number().int(),
  revisions: z.array(z.number().int()).readonly(),
  runs: z.array(StoredRunSchema).readonly(),
  edges: z.array(StoredEdgeSchema).readonly(),
  findings: z.array(StoredFindingSchema).readonly(),
  unexplained: z.array(StoredUnexplainedSchema).readonly(),
  readings: z.array(NamesARevisionSchema).readonly(),
  assets: z.array(NamesARevisionSchema).readonly(),
})

export type StoredAnswers = z.infer<typeof StoredAnswersSchema>

type StoredEdge = z.infer<typeof StoredEdgeSchema>

export type Invariant = {
  readonly name: string
  readonly says: string
  readonly reads: (stored: StoredAnswers) => number
  readonly holds: (stored: StoredAnswers) => readonly string[]
}

const NOTHING = 0

const ONE = 1

const groupedBy = <Row, Key>(rows: readonly Row[], by: (row: Row) => Key): ReadonlyMap<Key, readonly Row[]> => {
  const held = new Map<Key, Row[]>()
  for (const row of rows) {
    const at = by(row)
    const standing = held.get(at)
    if (standing === undefined) held.set(at, [row])
    else standing.push(row)
  }
  return held
}

const asEdgeRow = (row: StoredEdge) => ({
  kind: row.kind,
  leftObject: `${row.kind}|${row.leftKey}`,
  rightObject: row.rightKey === null ? null : `${row.kind}|${row.rightKey}`,
  leftKey: row.leftKey,
  rightKey: row.rightKey,
  state: row.state,
  runs: row.runs,
  missing: row.missing,
  relation: row.relation,
  confidence: row.confidence,
  margin: row.margin,
  ...reasonColumns(row.reason, row.reasonDetail),
  movedFrom: null,
  movedWhy: null,
  coverId: row.coverId,
  coverLevel: row.coverLevel,
  refusedTests: row.refusedTests,
  refusedConfidence: row.refusedConfidence,
  refusedMargin: row.refusedMargin,
  refusedWhy: row.refusedWhy,
})

const seatsOfRevision = (rows: readonly StoredEdge[], revision: number) =>
  mappingOfKind(
    reviveMapping(
      mappingOfRows({edges: rows.map(asEdgeRow), ballots: [], revision: String(revision), fingerprints: null}),
    ),
    SOLVED_KIND,
  )

const countsItsSeats: Invariant = {
  name: 'a count of nodes counts design nodes',
  says: 'Check.quality.{nodes,seated,missed,invented} are the arithmetic of the design nodes a pairing seated and refused, not of the rows that hold them',
  reads: (stored) => groupedBy(stored.edges, (edge) => edge.revision).size,
  holds: (stored) => {
    const broken: string[] = []
    for (const [revision, rows] of groupedBy(stored.edges, (edge) => edge.revision)) {
      const seats = seatsOfRevision(rows, revision)
      if (seats === null) continue
      const quality = readQuality(seats, null)
      const nodes = new Set(seats.standings.map((entry) => entry.at.left.key))
      const seated = new Set(
        seats.standings.flatMap((entry) =>
          entry.standing.state === 'matched' || entry.standing.state === 'tentative' ? [entry.at.left.key] : [],
        ),
      )
      const refused = readUnpaired(seats).length
      const held = `${seats.standings.length} fom-dom rows`
      if (quality.nodes !== nodes.size)
        broken.push(
          `revision ${revision}: quality.nodes ${quality.nodes} against ${nodes.size} design nodes in ${held}`,
        )
      if (quality.seated !== seated.size)
        broken.push(
          `revision ${revision}: quality.seated ${quality.seated} against ${seated.size} design nodes seated in ${held}`,
        )
      if (quality.seated + refused !== quality.nodes)
        broken.push(
          `revision ${revision}: quality.seated ${quality.seated} + ${refused} refused is not quality.nodes ${quality.nodes}`,
        )
      if (quality.missed !== refused + quality.invented)
        broken.push(
          `revision ${revision}: quality.missed ${quality.missed} against ${refused} refused + ${quality.invented} invented`,
        )
      if (quality.invented !== quality.seated - quality.kept)
        broken.push(
          `revision ${revision}: quality.invented ${quality.invented} against seated ${quality.seated} - kept ${quality.kept}`,
        )
    }
    return broken
  },
}

const namesItsCause: Invariant = {
  name: 'a cause names the cause it was minted from',
  says: 'Check.readings[].cause is the fingerprint of the kind, states and answer the same reading carries',
  reads: (stored) => stored.findings.length,
  holds: (stored) =>
    stored.findings.flatMap((row) => {
      const answer =
        row.answered === 'absent'
          ? {answered: row.answered, because: row.because}
          : {answered: row.answered, verdict: row.verdict, observed: row.observed}
      const minted = mintFingerprint({kind: row.kind, states: row.states, answer})
      return minted === row.cause
        ? []
        : [
            `revision ${row.revision} region ${row.region} ${row.kind} ${row.statedKey}: cause ${row.cause} against ${minted}, minted from its own kind, states and ${row.answered} answer`,
          ]
    }),
}

export const hintsThatStillFit = (stored: StoredAnswers) =>
  stored.findings.flatMap((row) => {
    const read = HintSchema.safeParse(row.hint)
    return read.success ? [{row, hint: read.data}] : []
  })

const namesItsStatement: Invariant = {
  name: 'a statement names the statement it was minted from',
  says: 'Check.readings[].seen[].stated identifies a reading by a fingerprint of its own design node, kind and stated body',
  reads: (stored) => hintsThatStillFit(stored).length,
  holds: (stored) =>
    hintsThatStillFit(stored).flatMap(({row, hint}) => {
      const minted = mintFingerprint({node: row.statedKey, kind: row.kind, states: statedByTheDesign(hint)})
      return minted === row.statement
        ? []
        : [
            `revision ${row.revision} region ${row.region} ${row.kind} ${row.statedKey}: statement ${row.statement} against ${minted}, minted from its own statedKey, kind and hint`,
          ]
    }),
}

const widthsLieInTheirInterval: Invariant = {
  name: 'a reading was taken at widths its own interval holds',
  says: 'Check.readings[].seen[].widths all lie inside seen[].interval, so the widths a reading names are widths the interval covers',
  reads: (stored) => stored.findings.reduce((total, row) => total + row.widths.length, NOTHING),
  holds: (stored) =>
    stored.findings.flatMap((row) =>
      row.widths.flatMap((width) =>
        width >= row.widthFrom && width <= row.widthTo
          ? []
          : [
              `revision ${row.revision} region ${row.region} ${row.kind} ${row.statedKey}: width ${width} outside the interval [${row.widthFrom}, ${row.widthTo}] it is reported under`,
            ],
      ),
    ),
}

const pairingSaysOneThing: Invariant = {
  name: 'a reading states one page pairing',
  says: 'Check.readings[].seen[].pairing.page agrees with the confidence and margin the same reading is filed under',
  reads: (stored) => stored.findings.length,
  holds: (stored) =>
    stored.findings.flatMap((row) => {
      const confidence = row.pairing.page?.confidence ?? null
      const margin = row.pairing.page?.margin ?? null
      return confidence === row.pageConfidence && margin === row.pageMargin
        ? []
        : [
            `revision ${row.revision} region ${row.region} ${row.kind} ${row.statedKey}: filed at ${row.pageConfidence}/${row.pageMargin} and its pairing.page says ${confidence}/${margin}`,
          ]
    }),
}

const coverHoldsItsAnchor: Invariant = {
  name: 'a cover a row names is a cover that row sits in',
  says: 'Check.readings[].seen[].says.cover names a cover whose anchor stands at the same revision, so a reader given a level can find the level it hangs from',
  reads: (stored) => stored.edges.filter((edge) => edge.coverId !== null).length,
  holds: (stored) => {
    const broken: string[] = []
    for (const [revision, rows] of groupedBy(stored.edges, (edge) => edge.revision)) {
      const covered = rows.filter((row) => row.coverId !== null)
      for (const [cover, members] of groupedBy(covered, (row) => row.coverId)) {
        const anchors = members.filter((row) => row.coverLevel === COVER_ANCHOR)
        if (anchors.length === ONE) continue
        broken.push(
          `revision ${revision} cover ${cover}: ${anchors.length} rows at level ${COVER_ANCHOR} of ${members.length}, at levels ${members.map((row) => row.coverLevel).join(', ')} and standing ${members.map((row) => row.state).join(', ')}`,
        )
      }
    }
    return broken
  },
}

const everyRowNamesARun: Invariant = {
  name: 'a stored row names a run the store holds',
  says: 'Check.behind[].revision points at a run every stored projection of it can be read from, so a reader following it to from: runs finds the run',
  reads: (stored) => stored.findings.length + stored.unexplained.length + stored.readings.length + stored.assets.length,
  holds: (stored) => {
    const runs = new Set(stored.runs.map((run) => run.revision))
    const named = [
      ...stored.findings.map((row) => ({table: 'findings', revision: row.revision})),
      ...stored.unexplained.map((row) => ({table: 'unexplained', revision: row.revision})),
      ...stored.readings.map((row) => ({table: 'readings', revision: row.revision})),
      ...stored.assets.map((row) => ({table: 'assets', revision: row.revision})),
    ]
    const orphaned = named.filter((row) => !runs.has(row.revision))
    return [...groupedBy(orphaned, (row) => row.revision)].map(
      ([revision, rows]) =>
        `revision ${revision} has no run row, and ${rows.length} rows name it, in ${[...new Set(rows.map((row) => row.table))].join(' and ')}`,
    )
  },
}

const oneRegion = (stored: StoredAnswers, revision: number): boolean =>
  new Set(stored.findings.filter((row) => row.revision === revision).map((row) => row.region)).size <= ONE

const tallyCountsWhatIsKept: Invariant = {
  name: 'a reported tally counts the readings the store kept',
  says: 'a revision holding one region keeps as many readings as the deltasReported it is filed under, so from: runs and from: findings answer the same number',
  reads: (stored) => stored.runs.filter((run) => run.deltasReported !== null && oneRegion(stored, run.revision)).length,
  holds: (stored) =>
    stored.runs.flatMap((run) => {
      if (run.deltasReported === null || !oneRegion(stored, run.revision)) return []
      const rows = stored.findings.filter((row) => row.revision === run.revision)
      if (rows.length === run.deltasReported) return []
      const answered = (verdict: string) => rows.filter((row) => row.verdict === verdict).length
      return [
        `revision ${run.revision}: deltasReported ${run.deltasReported} against ${rows.length} readings kept, honoured ${run.deltasHonoured} against ${answered('honoured')}, violated ${run.deltasViolated} against ${answered('violated')}, advisory ${run.deltasAdvisory} against ${answered('advisory')}`,
      ]
    }),
}

type Unexplained = z.infer<typeof StoredUnexplainedSchema>

const UNEXPLAINED_READINGS: readonly {
  readonly broken: (row: Unexplained) => boolean
  readonly said: (row: Unexplained) => string
}[] = [
  {
    broken: (row) => row.differing > row.pixels,
    said: (row) => `differing ${row.differing} of ${row.pixels} pixels weighed`,
  },
  {
    broken: (row) => row.differing === NOTHING,
    said: (row) => `${row.pixels} pixels weighed, none of them differing, and it says ${row.says}`,
  },
  {
    broken: (row) => row.pixels > NOTHING && Math.min(row.boxW, row.boxH) <= NOTHING,
    said: (row) => `${row.pixels} pixels weighed in a ${row.boxW}x${row.boxH} box`,
  },
  {
    broken: (row) => row.expectedByChance < NOTHING || row.expectedByChance > ONE,
    said: (row) => `expectedByChance ${row.expectedByChance} is not a probability`,
  },
]

const unexplainedIsUnexplained: Invariant = {
  name: 'an unexplained region has something unexplained in it',
  says: 'Check.unexplained[] weighs pixels inside a box with an area, differs in some of them, and states a chance that is a probability',
  reads: (stored) => stored.unexplained.length,
  holds: (stored) =>
    stored.unexplained.flatMap((row) =>
      UNEXPLAINED_READINGS.filter((reading) => reading.broken(row)).map(
        (reading) =>
          `revision ${row.revision} region ${row.region} ${row.designKey ?? row.pageKey ?? 'unkeyed'}: ${reading.said(row)}`,
      ),
    ),
}

export const STORED_ANSWER_INVARIANTS: readonly Invariant[] = [
  countsItsSeats,
  namesItsCause,
  namesItsStatement,
  widthsLieInTheirInterval,
  pairingSaysOneThing,
  coverHoldsItsAnchor,
  everyRowNamesARun,
  tallyCountsWhatIsKept,
  unexplainedIsUnexplained,
]
