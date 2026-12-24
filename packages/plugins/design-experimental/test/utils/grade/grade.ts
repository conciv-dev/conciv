import {readFile} from 'node:fs/promises'
import {basename, join} from 'node:path'
import {Effect} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../../../src/errors/errors.js'
import type {Hint} from '../../../src/hints/hint.js'
import {namesTheSameTypeface, stackNames} from '../../../src/hints/typeface.js'
import type {Departure, DepartureGroup, Looked, Pictured, PicturesHeld} from '../../../src/tools/schemas.js'
import {fixturesAt} from '../corpus/corpus.js'

const LabelSchema = z.enum(['real', 'wrong-node', 'false', 'ambiguous'])

const MemberSchema = z.strictObject({
  design: z.string().min(1),
  kind: z.string().min(1),
  property: z.string().min(1).optional(),
})

const LabelledSchema = z.strictObject({
  label: LabelSchema,
  mechanism: z.string().min(1),
  why: z.string().min(1),
  counted: z.strictObject({false: z.number().int().nonnegative()}).optional(),
  matches: z.strictObject({kind: z.string().min(1), property: z.string().min(1).optional()}).optional(),
  members: z.array(MemberSchema).nonempty(),
})

const EvidenceSchema = z.strictObject({
  route: z.string().min(1),
  width: z.number().int().positive(),
  design: z.string().min(1),
  kind: z.string().min(1),
})

const PredictionSchema = z.strictObject({
  number: z.number().int().positive(),
  departure: z.string().min(1),
  verdict: z.enum(['named', 'wrong-node', 'missed']),
  evidence: z.array(EvidenceSchema),
  wrongNode: z.array(EvidenceSchema),
  expressedBy: z.array(z.string().min(1)),
  note: z.string().min(1),
})

const JudgedRunSchema = z.strictObject({
  route: z.string().min(1),
  width: z.number().int().positive(),
  design: z.string().min(1),
  variant: z.string().min(1),
  violated: z.number().int().nonnegative(),
  counted: z.strictObject({
    real: z.number().int().nonnegative(),
    wrongNode: z.number().int().nonnegative(),
    false: z.number().int().nonnegative(),
  }),
  labels: z.array(LabelledSchema).nonempty(),
})

const JudgementSchema = z.strictObject({
  judgement: z.strictObject({
    document: z.string().min(1),
    judged: z.string().min(1),
    base: z.string().min(1),
    note: z.string().min(1),
  }),
  counted: z.strictObject({
    violated: z.number().int().nonnegative(),
    real: z.number().int().nonnegative(),
    wrongNode: z.number().int().nonnegative(),
    false: z.number().int().nonnegative(),
    predicted: z.number().int().positive(),
    named: z.number().int().nonnegative(),
    namedAtTheWrongNode: z.number().int().nonnegative(),
    missed: z.number().int().nonnegative(),
  }),
  predictions: z.array(PredictionSchema).nonempty(),
  runs: z.array(JudgedRunSchema).nonempty(),
})

export type Judgement = z.infer<typeof JudgementSchema>

export type JudgedRun = z.infer<typeof JudgedRunSchema>

export type Label = z.infer<typeof LabelSchema>

export const LABELLED_PLAYGROUND = 'playground-2026-12-22.json'

const GRADED_UNDER = 'test/fixtures/graded/'

const gradedDirectory = fixturesAt(GRADED_UNDER)

const readDetail = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

export const readJudgement = (file: string): Effect.Effect<Judgement, DesignError> =>
  Effect.tryPromise({
    try: async () => JudgementSchema.parse(JSON.parse(await readFile(gradedDirectory + file, 'utf8'))),
    catch: (cause) => designErrors.UNPARSED({file, detail: readDetail(cause)}),
  })

export type GradedRun = {
  readonly route: string
  readonly width: number
  readonly departures: readonly DepartureGroup[]
  readonly pictures: PicturesHeld
  readonly compared: Looked['compared']
}

export type Shown = {
  readonly page: string
  readonly design: string
  readonly difference: string | null
}

export type Claimed = 'enumerated' | 'covered-by-family' | 'no-label-covers-it'

export type Settled = 'real' | 'false'

export type Reading =
  | {readonly settled: 'verdict'; readonly verdict: Settled; readonly design: string; readonly page: string}
  | {readonly settled: 'unsettled'; readonly because: string}

export type Named = {
  readonly design: string
  readonly kind: string
  readonly place: string
  readonly label: Label | null
  readonly read: Reading
  readonly claimed: Claimed
  readonly pictured: boolean
  readonly shown: Shown | null
  readonly states: string | null
}

export type FamilyClaim = {
  readonly label: Label
  readonly kind: string
  readonly mechanism: string
  readonly enumerated: number
  readonly byFamily: number
}

export type Unpictured = {
  readonly reason: string
  readonly places: number
}

export type Uncovered = {
  readonly kind: string
  readonly seen: readonly Named[]
}

export type Spanned = {
  readonly least: number
  readonly most: number
}

export type RunGrade = {
  readonly route: string
  readonly width: number
  readonly variant: string
  readonly violated: number
  readonly causes: number
  readonly judged: JudgedRun['counted']
  readonly real: number
  readonly wrongNode: number
  readonly false: number
  readonly derivedReal: number
  readonly derivedFalse: number
  readonly contradicted: readonly Named[]
  readonly ambiguous: number
  readonly ambiguousFalse: number
  readonly ambiguousMembers: number
  readonly ambiguousReal: Spanned
  readonly pictured: number
  readonly sided: number
  readonly unpictured: readonly Unpictured[]
  readonly enumerated: number
  readonly byFamily: number
  readonly familyClaims: readonly FamilyClaim[]
  readonly reported: readonly Named[]
  readonly gone: readonly Named[]
  readonly unaccounted: readonly Uncovered[]
  readonly pictures: PicturesHeld
  readonly compared: Looked['compared']
}

export type PredictionGrade = {
  readonly number: number
  readonly departure: string
  readonly judged: PredictionGrade['reads']
  readonly reads: 'named' | 'wrong-node' | 'missed' | 'unjudged'
  readonly missing: readonly string[]
  readonly said: string
}

export type Grade = {
  readonly document: string
  readonly judged: Judgement['counted']
  readonly predictions: readonly PredictionGrade[]
  readonly runs: readonly RunGrade[]
  readonly unsettled: readonly string[]
}

const NONE = 0

const ONE = 1

const UNPLACED = 'unplaced'

const readViolated = (run: GradedRun): readonly DepartureGroup[] =>
  run.departures.filter((one) => one.cause.answer.answered === 'scored' && one.cause.answer.verdict === 'violated')

const seenIn = (groups: readonly DepartureGroup[]): readonly Departure[] => groups.flatMap((group) => group.seen)

const readPlace = (departure: Departure): string =>
  departure.place.placed === 'source'
    ? `${departure.place.source.file}:${String(departure.place.source.line)}`
    : UNPLACED

const carriesCrops = (departure: Departure): boolean => departure.pixels.pictures.pictured === 'crops'

const carriesSides = (departure: Departure): boolean => departure.pixels.pictures.pictured === 'sides'

const pictures = (departure: Departure): boolean => carriesCrops(departure) || carriesSides(departure)

const readDigests = (held: Pictured): Shown | null =>
  held.pictured === 'unread'
    ? null
    : {page: held.page, design: held.design, difference: held.pictured === 'crops' ? held.difference : null}

const fileAt = (kept: {readonly folder: string; readonly suffix: string}, digest: string): string =>
  join(kept.folder, `${digest}${kept.suffix}`)

const openedAt = (input: {readonly departure: Departure; readonly pictures: PicturesHeld}): Shown | null => {
  const digests = readDigests(input.departure.pixels.pictures)
  const kept = input.pictures
  if (digests === null || kept.held !== 'folder') return null
  return {
    page: fileAt(kept, digests.page),
    design: fileAt(kept, digests.design),
    difference: digests.difference === null ? null : fileAt(kept, digests.difference),
  }
}

const NAMES_ITS_PLACE: readonly string[] = ['kind', 'target', 'design']

const NOTHING_BEYOND_ITS_KIND = 'nothing beyond its kind'

const statedBy = (hint: Departure['hint']): string => {
  const said = Object.entries(hint).filter(([field]) => !NAMES_ITS_PLACE.includes(field))
  return said.length === NONE ? NOTHING_BEYOND_ITS_KIND : JSON.stringify(Object.fromEntries(said))
}

const UNSTATED_WITHOUT_A_FINDING = 'no finding in hand to state anything'

const STATES_NO_FACE = 'the finding states a step and no face, and nothing in it holds the step the page renders'

const STATES_A_STEP_AS_WELL =
  'the page asks for the face the design states, and the finding states a step as well, which nothing in it settles'

const PAGE_WORDS_UNREAD = 'the finding carries no words the page rendered, so there is no page side to read'

const sayNoRuleReadsBothSides = (kind: string): string =>
  `no rule reads both sides of a ${kind} finding: the grade settles the two kinds whose finding names each side outright, type and text, and leaves the rest to a person`

const statedFace = (stated: {readonly family: string; readonly style: string | null}): string =>
  `the design states ${stated.family}${stated.style === null ? '' : ` ${stated.style}`}`

const readTypeface = (hint: Extract<Hint, {readonly kind: 'type'}>): Reading => {
  const typeface = hint.typeface
  if (typeface === null) return {settled: 'unsettled', because: STATES_NO_FACE}
  const asks = typeface.asks
  const asksForIt =
    asks.renders === 'deferred'
      ? stackNames(asks.stack, typeface.states.family)
      : namesTheSameTypeface(typeface.states, asks.family)
  const page =
    asks.renders === 'deferred'
      ? `the page asks ${asks.stack}, which defers to ${asks.to} and never names it`
      : `the page asks ${asks.family}`
  if (!asksForIt) return {settled: 'verdict', verdict: 'real', design: statedFace(typeface.states), page}
  if (hint.token !== null) return {settled: 'unsettled', because: STATES_A_STEP_AS_WELL}
  return {settled: 'verdict', verdict: 'false', design: statedFace(typeface.states), page}
}

const readSaid = (hint: Extract<Hint, {readonly kind: 'text'}>): Reading => {
  const renders = hint.renders
  if (renders === null || hint.difference === 'unread') return {settled: 'unsettled', because: PAGE_WORDS_UNREAD}
  return {
    settled: 'verdict',
    verdict: hint.says === renders.trim() ? 'false' : 'real',
    design: `the design says ${hint.says}`,
    page: `the page renders ${renders.trim()}`,
  }
}

const readEvidence = (hint: Hint): Reading => {
  if (hint.kind === 'type') return readTypeface(hint)
  if (hint.kind === 'text') return readSaid(hint)
  return {settled: 'unsettled', because: sayNoRuleReadsBothSides(hint.kind)}
}

const settledBy = (named: Named): Label | null =>
  named.label ?? (named.read.settled === 'verdict' ? named.read.verdict : null)

const contradicts = (named: Named): boolean =>
  named.read.settled === 'verdict' &&
  (named.label === 'real' || named.label === 'false') &&
  named.label !== named.read.verdict

const derivedAs = (named: readonly Named[], verdict: Settled): number =>
  named.filter((one) => one.label === null && one.read.settled === 'verdict' && one.read.verdict === verdict).length

const namedBy = (input: {
  readonly departure: Departure
  readonly held: Labelled | undefined
  readonly pictures: PicturesHeld
}): Named => ({
  design: input.departure.design.key,
  kind: input.departure.hint.kind,
  place: readPlace(input.departure),
  label: input.held?.label ?? null,
  read: readEvidence(input.departure.hint),
  claimed: claimedBy(input.held, input.departure),
  pictured: pictures(input.departure),
  shown: openedAt(input),
  states: statedBy(input.departure.hint),
})

const unpicturedBy = (departures: readonly Departure[]): readonly Unpictured[] => {
  const counted = new Map<string, number>()
  for (const departure of departures) {
    const held = departure.pixels.pictures
    if (held.pictured !== 'unread') continue
    counted.set(held.reason, (counted.get(held.reason) ?? NONE) + ONE)
  }
  return [...counted].map(([reason, places]) => ({reason, places}))
}

const readProperty = (departure: Departure): string | null =>
  'property' in departure.hint && typeof departure.hint.property === 'string' ? departure.hint.property : null

const claims = (member: z.infer<typeof MemberSchema>, departure: Departure): boolean =>
  member.design === departure.stated.key &&
  member.kind === departure.hint.kind &&
  (member.property === undefined || member.property === readProperty(departure))

const enumerates = (label: Labelled, departure: Departure): boolean =>
  label.members.some((one) => claims(one, departure))

const claimedBy = (label: Labelled | undefined, departure: Departure): Claimed => {
  if (label === undefined) return 'no-label-covers-it'
  return enumerates(label, departure) ? 'enumerated' : 'covered-by-family'
}

const holds = (label: z.infer<typeof LabelledSchema>, departure: Departure): boolean => {
  const matches = label.matches
  const namesThisKind = matches !== undefined && matches.kind === departure.hint.kind
  if (namesThisKind && matches.property !== undefined && matches.property !== readProperty(departure)) return false
  if (label.members.some((one) => claims(one, departure))) return true
  return namesThisKind
}

type Labelled = z.infer<typeof LabelledSchema>

const labelFor = (judged: JudgedRun, departure: Departure): Labelled | undefined =>
  judged.labels.find((label) => holds(label, departure))

const ambiguousLabels = (judged: JudgedRun): readonly Labelled[] =>
  judged.labels.filter((label) => label.label === 'ambiguous')

const heldBy = (judged: JudgedRun, label: Labelled, departures: readonly Departure[]): number =>
  departures.filter((departure) => labelFor(judged, departure) === label).length

const countedFalse = (label: Labelled): number => label.counted?.false ?? NONE

const membersOfAmbiguity = (judged: JudgedRun): number =>
  ambiguousLabels(judged).reduce((held, label) => held + label.members.length, NONE)

const splitOfAmbiguity = (judged: JudgedRun, departures: readonly Departure[]): Spanned =>
  ambiguousLabels(judged).reduce<Spanned>(
    (held, label) => {
      const judgedFalse = countedFalse(label)
      const judgedReal = Math.max(NONE, label.members.length - judgedFalse)
      const reported = Math.min(heldBy(judged, label, departures), judgedFalse + judgedReal)
      return {
        least: held.least + Math.max(NONE, reported - judgedFalse),
        most: held.most + Math.min(reported, judgedReal),
      }
    },
    {least: NONE, most: NONE},
  )

const counted = (labels: readonly (Label | null)[], named: Label): number =>
  labels.filter((label) => label === named).length

const goneFrom = (judged: JudgedRun, departures: readonly Departure[]): readonly Named[] =>
  judged.labels.flatMap((label) =>
    label.members
      .filter((member) => !departures.some((one) => claims(member, one)))
      .map((member) => ({
        design: member.design,
        kind: member.kind,
        place: label.mechanism,
        label: label.label,
        read: {settled: 'unsettled', because: UNSTATED_WITHOUT_A_FINDING},
        claimed: 'enumerated',
        pictured: false,
        shown: null,
        states: null,
      })),
  )

const uncoveredBy = (input: {readonly judged: JudgedRun; readonly run: GradedRun}): readonly Uncovered[] =>
  readViolated(input.run).flatMap((group): readonly Uncovered[] => {
    const seen = group.seen
      .map((departure) => namedBy({departure, held: labelFor(input.judged, departure), pictures: input.run.pictures}))
      .filter((one) => settledBy(one) === null)
    return seen.length === NONE ? [] : [{kind: group.cause.kind, seen}]
  })

const familyClaimsIn = (judged: JudgedRun, departures: readonly Departure[]): readonly FamilyClaim[] =>
  judged.labels.flatMap((label): readonly FamilyClaim[] => {
    const matches = label.matches
    if (matches === undefined) return []
    const claimedHere = departures.filter((departure) => labelFor(judged, departure) === label)
    const byFamily = claimedHere.filter((departure) => !enumerates(label, departure)).length
    if (byFamily === NONE) return []
    return [
      {
        label: label.label,
        kind: matches.kind,
        mechanism: label.mechanism,
        enumerated: claimedHere.length - byFamily,
        byFamily,
      },
    ]
  })

const claimedAs = (named: readonly Named[], claimed: Claimed): number =>
  named.filter((one) => one.claimed === claimed).length

const gradedRun = (judged: JudgedRun, run: GradedRun): RunGrade => {
  const groups = readViolated(run)
  const departures = seenIn(groups)
  const labelling = departures.map((departure) => labelFor(judged, departure))
  const reportedNow = departures.map((departure, at) =>
    namedBy({departure, held: labelling[at], pictures: run.pictures}),
  )
  const labels = reportedNow.map(settledBy)
  return {
    route: judged.route,
    width: judged.width,
    variant: judged.variant,
    violated: departures.length,
    causes: groups.length,
    judged: judged.counted,
    real: counted(labels, 'real'),
    wrongNode: counted(labels, 'wrong-node'),
    false: counted(labels, 'false'),
    derivedReal: derivedAs(reportedNow, 'real'),
    derivedFalse: derivedAs(reportedNow, 'false'),
    contradicted: reportedNow.filter(contradicts),
    ambiguous: counted(labels, 'ambiguous'),
    ambiguousFalse: ambiguousLabels(judged).reduce((held, label) => held + countedFalse(label), NONE),
    ambiguousMembers: membersOfAmbiguity(judged),
    ambiguousReal: splitOfAmbiguity(judged, departures),
    pictured: departures.filter(carriesCrops).length,
    sided: departures.filter(carriesSides).length,
    unpictured: unpicturedBy(departures),
    enumerated: claimedAs(reportedNow, 'enumerated'),
    byFamily: claimedAs(reportedNow, 'covered-by-family'),
    familyClaims: familyClaimsIn(judged, departures),
    reported: reportedNow,
    gone: goneFrom(judged, departures),
    unaccounted: uncoveredBy({judged, run}),
    pictures: run.pictures,
    compared: run.compared,
  }
}

const reported = (runs: readonly GradedRun[], evidence: z.infer<typeof EvidenceSchema>): boolean =>
  runs.some(
    (run) =>
      run.route === evidence.route &&
      run.width === evidence.width &&
      seenIn(readViolated(run)).some((one) => one.stated.key === evidence.design && one.hint.kind === evidence.kind),
  )

const readAbsent = (
  runs: readonly GradedRun[],
  evidence: readonly z.infer<typeof EvidenceSchema>[],
): readonly string[] =>
  evidence.filter((one) => !reported(runs, one)).map((one) => `${one.design} ${one.kind} at ${one.route}@${one.width}`)

const expressedNow = (runs: readonly GradedRun[], kinds: readonly string[]): readonly string[] =>
  runs.flatMap((run) =>
    seenIn(readViolated(run))
      .filter((one) => kinds.includes(one.hint.kind))
      .map((one) => `${one.design.key} ${one.hint.kind} at ${run.route}@${String(run.width)}`),
  )

const readsNow = (
  prediction: z.infer<typeof PredictionSchema>,
  runs: readonly GradedRun[],
): {readonly reads: PredictionGrade['reads']; readonly missing: readonly string[]} => {
  const missingEvidence = readAbsent(runs, prediction.evidence)
  const missingWrongNode = readAbsent(runs, prediction.wrongNode)
  if (prediction.evidence.length > NONE)
    return missingEvidence.length === NONE
      ? {reads: prediction.verdict, missing: missingWrongNode}
      : {reads: 'unjudged', missing: [...missingEvidence, ...missingWrongNode]}
  if (prediction.wrongNode.length > NONE)
    return missingWrongNode.length === NONE
      ? {reads: 'wrong-node', missing: []}
      : {reads: 'unjudged', missing: missingWrongNode}
  const now = expressedNow(runs, prediction.expressedBy)
  return now.length === NONE ? {reads: 'missed', missing: []} : {reads: 'unjudged', missing: now}
}

const gradedPrediction = (
  prediction: z.infer<typeof PredictionSchema>,
  runs: readonly GradedRun[],
): PredictionGrade => ({
  number: prediction.number,
  departure: prediction.departure,
  judged: prediction.verdict,
  said: prediction.note,
  ...readsNow(prediction, runs),
})

const findRun = (runs: readonly GradedRun[], judged: JudgedRun): GradedRun | null =>
  runs.find((run) => run.route === judged.route && run.width === judged.width) ?? null

export const gradedAgainst = (input: {readonly judgement: Judgement; readonly runs: readonly GradedRun[]}): Grade => {
  const settled = input.judgement.runs.flatMap((judged) => {
    const run = findRun(input.runs, judged)
    return run === null ? [] : [gradedRun(judged, run)]
  })
  return {
    document: input.judgement.judgement.document,
    judged: input.judgement.counted,
    predictions: input.judgement.predictions.map((prediction) => gradedPrediction(prediction, input.runs)),
    runs: settled,
    unsettled: input.judgement.runs
      .filter((judged) => findRun(input.runs, judged) === null)
      .map((judged) => `${judged.route}@${String(judged.width)} ${judged.variant}`),
  }
}

const summed = (runs: readonly RunGrade[], of: (run: RunGrade) => number): number =>
  runs.reduce((held, run) => held + of(run), NONE)

const named = (grade: Grade, reads: PredictionGrade['reads']): number =>
  grade.predictions.filter((prediction) => prediction.reads === reads).length

const runLine = (run: RunGrade): string =>
  `  ${run.route}@${String(run.width)} ${String(run.violated)} reported over ${String(run.causes)} causes (judged ${String(run.judged.real + run.judged.wrongNode + run.judged.false)}): real ${String(run.real)}/${String(run.judged.real)}, wrong node ${String(run.wrongNode)}/${String(run.judged.wrongNode)}, false ${String(run.false)}/${String(run.judged.false)}, ambiguous ${String(run.ambiguous)}, unaccounted ${String(run.unaccounted.length)}`

const unpicturedAcross = (runs: readonly RunGrade[]): readonly Unpictured[] => {
  const across = new Map<string, number>()
  for (const run of runs)
    for (const one of run.unpictured) across.set(one.reason, (across.get(one.reason) ?? NONE) + one.places)
  return [...across].toSorted(([, held], [, next]) => next - held).map(([reason, places]) => ({reason, places}))
}

const shownAt = (shown: Shown | null): string =>
  shown === null
    ? ''
    : `, page ${shown.page}, design ${shown.design}${shown.difference === null ? '' : `, difference ${shown.difference}`}`

const fileNames = (shown: Shown): Shown => ({
  page: basename(shown.page),
  design: basename(shown.design),
  difference: shown.difference === null ? null : basename(shown.difference),
})

const unjudgedPlace = (place: Named): string =>
  `${place.design} placed ${place.place}, states ${place.states ?? UNSTATED_WITHOUT_A_FINDING}, unsettled because ${place.read.settled === 'unsettled' ? place.read.because : UNSTATED_WITHOUT_A_FINDING}${shownAt(place.shown)}`

const placeLine = (one: Named): string =>
  `    ${one.label ?? 'unjudged'} ${one.kind} ${one.design} placed ${one.place}${shownAt(one.shown === null ? null : fileNames(one.shown))}`

const picturesLines = (run: RunGrade): readonly string[] => [
  `  ${run.route}@${String(run.width)} keeps its pictures ${
    run.pictures.held === 'folder'
      ? `at ${run.pictures.folder}, one file per digest a finding names, each suffixed ${run.pictures.suffix}`
      : `nowhere it can name: ${run.pictures.reason}`
  }`,
  ...run.reported.filter((one) => one.shown !== null).map(placeLine),
]

const THOUSANDTHS = 1000

const roughly = (scale: number): string => String(Math.round(scale * THOUSANDTHS) / THOUSANDTHS)

const comparedLine = (run: RunGrade, compared: NonNullable<RunGrade['compared']>): string =>
  `  ${run.route}@${String(run.width)} at ${roughly(compared.scale)}x over ${String(compared.region.w)} by ${String(compared.region.h)} pixels: ${String(compared.differing)} of ${String(compared.region.w * compared.region.h)} differing, with ${String(compared.outside.page)} page pixels and ${String(compared.outside.design)} design pixels outside what the two pictures share`

const comparedLines = (runs: readonly RunGrade[]): readonly string[] =>
  runs.flatMap((run) => (run.compared === null ? [] : [comparedLine(run, run.compared)]))

const predictionLine = (prediction: PredictionGrade): string =>
  `  ${String(prediction.number)} ${prediction.departure}: judged ${prediction.judged}, reads ${prediction.reads}${prediction.missing.length === NONE ? '' : ` (${prediction.missing.join(', ')})`}`

const sumSpans = (runs: readonly RunGrade[], of: (run: RunGrade) => Spanned): Spanned => ({
  least: summed(runs, (run) => of(run).least),
  most: summed(runs, (run) => of(run).most),
})

const shiftedBy = (span: Spanned, by: number): Spanned => ({least: span.least + by, most: span.most + by})

const invertedWithin = (span: Spanned, whole: number): Spanned => ({
  least: whole - span.most,
  most: whole - span.least,
})

const readSpan = (span: Spanned): string =>
  span.least === span.most ? String(span.least) : `${String(span.least)} to ${String(span.most)}`

export const realSpan = (grade: Grade): Spanned =>
  shiftedBy(
    sumSpans(grade.runs, (run) => run.ambiguousReal),
    summed(grade.runs, (run) => run.real),
  )

export const falseSpan = (grade: Grade): Spanned =>
  shiftedBy(
    invertedWithin(
      sumSpans(grade.runs, (run) => run.ambiguousReal),
      summed(grade.runs, (run) => run.ambiguous),
    ),
    summed(grade.runs, (run) => run.false),
  )

const ambiguityLine = (grade: Grade): string =>
  `  ambiguous ${String(summed(grade.runs, (run) => run.ambiguous))} reported, of which the document's split puts ${readSpan(sumSpans(grade.runs, (run) => run.ambiguousReal))} real: it counts ${String(summed(grade.runs, (run) => run.ambiguousFalse))} of a family of ${String(summed(grade.runs, (run) => run.ambiguousMembers))} false and the rest inside its real total without naming which, so the fold reconciles to real ${readSpan(realSpan(grade))} and false ${readSpan(falseSpan(grade))}`

const familyLine = (grade: Grade): string =>
  `covered by family alone: ${String(summed(grade.runs, (run) => run.byFamily))} of the ${String(summed(grade.runs, (run) => run.enumerated + run.byFamily))} findings a label covers, where a label naming a kind through its matches claims every finding of that kind on its run and the other ${String(summed(grade.runs, (run) => run.enumerated))} are findings the judgement enumerates one by one; a family claim is a person saying a kind is wrong here, not a person having looked at each finding it covers, so a finding counted here is carried inside the real, wrong node and false fractions above without a person having seen it`

const claimLine = (input: {readonly run: RunGrade; readonly claim: FamilyClaim}): string =>
  `  ${input.run.route}@${String(input.run.width)} ${input.claim.label} ${input.claim.kind}: ${String(input.claim.byFamily)} covered by family alone and ${String(input.claim.enumerated)} enumerated, by ${input.claim.mechanism}`

const familyLines = (grade: Grade): readonly string[] =>
  grade.runs.flatMap((run) => run.familyClaims.map((claim) => claimLine({run, claim})))

type SettledPlaces = {
  readonly kind: string
  readonly verdict: Settled
  readonly design: string
  readonly page: string
  readonly places: number
  readonly examples: readonly string[]
}

const EXAMPLES = 3

const settledIn = (run: RunGrade): readonly Named[] =>
  run.reported.filter((one) => one.label === null && one.read.settled === 'verdict')

const settledAcross = (runs: readonly RunGrade[]): readonly SettledPlaces[] => {
  const across = new Map<string, SettledPlaces>()
  for (const run of runs)
    for (const one of settledIn(run)) {
      if (one.read.settled !== 'verdict') continue
      const key = `${one.kind} ${one.read.verdict} ${one.read.design} ${one.read.page}`
      const held = across.get(key)
      across.set(key, {
        kind: one.kind,
        verdict: one.read.verdict,
        design: one.read.design,
        page: one.read.page,
        places: (held?.places ?? NONE) + ONE,
        examples: [...(held?.examples ?? []), one.design].slice(NONE, EXAMPLES),
      })
    }
  return [...across.values()].toSorted((one, next) => next.places - one.places)
}

const settledLine = (one: SettledPlaces): string =>
  `  ${String(one.places)} places: a ${one.kind} finding reads ${one.verdict}, because ${one.design} and ${one.page}, at ${one.examples.join(', ')}`

const contradictionLine = (input: {readonly run: RunGrade; readonly one: Named}): string =>
  `  ${input.one.kind} ${input.one.design} at ${input.run.route}@${String(input.run.width)}: a person wrote ${String(input.one.label)} and the evidence reads ${input.one.read.settled === 'verdict' ? input.one.read.verdict : 'nothing'}, because ${input.one.read.settled === 'verdict' ? `${input.one.read.design} and ${input.one.read.page}` : UNSTATED_WITHOUT_A_FINDING}`

export const printedGrade = (grade: Grade): readonly string[] => {
  const unaccounted = grade.runs.flatMap((run) => run.unaccounted.map((one) => ({run, one})))
  const gone = grade.runs.flatMap((run) => run.gone.map((one) => ({run, one})))
  const compared = comparedLines(grade.runs)
  const settled = settledAcross(grade.runs)
  const contradicted = grade.runs.flatMap((run) => run.contradicted.map((one) => ({run, one})))
  return [
    `graded against ${grade.document}, which a person wrote after reading every finding`,
    '',
    `predictions: ${String(named(grade, 'named'))} named, ${String(named(grade, 'wrong-node'))} named at the wrong node, ${String(named(grade, 'missed'))} missed, ${String(named(grade, 'unjudged'))} nobody has judged yet (judged ${String(grade.judged.named)}/${String(grade.judged.namedAtTheWrongNode)}/${String(grade.judged.missed)} of ${String(grade.judged.predicted)})`,
    ...grade.predictions.map(predictionLine),
    '',
    `findings: ${String(summed(grade.runs, (run) => run.violated))} reported over ${String(summed(grade.runs, (run) => run.causes))} causes (judged ${String(grade.judged.violated)}), where a cause is one hint kind, one design statement and one observed answer, and the fractions below are counted over the places a person judged`,
    ...grade.runs.map(runLine),
    `  real ${String(summed(grade.runs, (run) => run.real))}/${String(grade.judged.real)}, wrong node ${String(summed(grade.runs, (run) => run.wrongNode))}/${String(grade.judged.wrongNode)}, false ${String(summed(grade.runs, (run) => run.false))}/${String(grade.judged.false)}`,
    `  of those, ${String(summed(grade.runs, (run) => run.derivedReal + run.derivedFalse))} carry no label a person wrote and the grade settles them from the two sides the finding itself states, ${String(summed(grade.runs, (run) => run.derivedReal))} real and ${String(summed(grade.runs, (run) => run.derivedFalse))} false, each quoting below the design fact and the page fact that settle it; a finding whose two sides the grade cannot read stays unaccounted rather than being guessed into either side`,
    ...settled.map(settledLine),
    `  findings where the evidence reads against the label a person wrote: ${String(contradicted.length)}, and a label stands as the authority wherever it exists, so these are reported and not applied`,
    ...contradicted.map(contradictionLine),
    ambiguityLine(grade),
    familyLine(grade),
    ...familyLines(grade),
    '',
    `findings carrying a picture of the node they are about: ${String(summed(grade.runs, (run) => run.pictured + run.sided))} of ${String(summed(grade.runs, (run) => run.violated))}, of which ${String(summed(grade.runs, (run) => run.pictured))} carry the three crops of a comparison and ${String(summed(grade.runs, (run) => run.sided))} carry the two sides apart, with the reason the pictures were not compared; a reader who can see nothing is told why`,
    ...unpicturedAcross(grade.runs).map((one) => `  ${String(one.places)} places: ${one.reason}`),
    ...grade.runs.flatMap(picturesLines),
    ...(compared.length === NONE
      ? []
      : [
          '',
          `compared pixel for pixel, at the one scale the two pictures came back at: ${String(compared.length)} of ${String(grade.runs.length)} pairs`,
          ...compared,
        ]),
    '',
    `gone, of the findings the judgement names: ${String(gone.length)}`,
    ...gone.map(
      ({run, one}) => `  ${one.design} ${one.kind} at ${run.route}@${String(run.width)}, labelled by ${one.place}`,
    ),
    '',
    `unaccounted, which no label covers and a person must judge next: ${String(unaccounted.length)}`,
    ...unaccounted.map(
      ({run, one}) =>
        `  ${one.kind} at ${run.route}@${String(run.width)}, over ${String(one.seen.length)} places of which ${String(one.seen.filter((place) => place.pictured).length)} carry a picture: ${one.seen.map(unjudgedPlace).join(' | ')}`,
    ),
    '',
    `pairs the judgement names that this grade could not settle: ${String(grade.unsettled.length)}`,
    ...grade.unsettled.map((one) => `  ${one}`),
    '',
    'a grade cannot label a finding nobody has seen and nothing settles: the unaccounted line above is not scored as correct, and a finding the grade settles from the two sides it states is counted as what that evidence says, with the evidence printed beside it, never as what a person would have said',
  ]
}
