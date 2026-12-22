import {Effect} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../../src/errors/errors.js'
import {compositionsFrom, pairingOptions} from '../../src/pairing/composition.js'
import {designStrategies} from '../../src/pairing/registry.js'
import {readChosen} from '../../src/pairing/strategies.js'
import {pairingFrom} from './bench/pairing-from.js'
import {sameReach, writtenRate, writtenReach} from './bench/run-score.js'
import {PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {baselineDesign, CHANNELS, formatRun, movedBetween, type Knobs, type Move, type RunRecord} from './design-run.js'

const HELD_TOLERANCES =
  'a tolerance and a band are read by the scorers and the readers at the module they live in, so no run can be asked for another set without changing them, which this command does not do'

const TargetSchema = z.strictObject({
  route: z.string().trim().min(1),
  design: z.strictObject({file: z.string().trim().min(1), node: z.string().trim().min(1)}),
  widths: z.array(z.number().int().positive()).nonempty().optional(),
})

const StepSchema = z.union([
  z.strictObject({before: z.string().min(1)}),
  z.strictObject({after: z.string().min(1)}),
  z.strictObject({blend: z.string().min(1), weight: z.number().positive()}),
  z.strictObject({use: z.string().min(1)}),
])

const SlotSchema = z.array(StepSchema).nonempty()

const RunConfigSchema = z.strictObject({
  project: z.string().trim().min(1).default('/repo'),
  target: TargetSchema,
  pairing: z
    .strictObject({
      nearness: SlotSchema.optional(),
      assignment: SlotSchema.optional(),
      text: SlotSchema.optional(),
      structure: SlotSchema.optional(),
      naming: SlotSchema.optional(),
    })
    .optional(),
  tolerances: z.unknown().optional(),
  band: z.unknown().optional(),
})

export type RunConfig = z.infer<typeof RunConfigSchema>

const readDetail = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

export const readRunConfig = (value: unknown): Effect.Effect<RunConfig, DesignError> =>
  Effect.gen(function* read() {
    const parsed = yield* Effect.try({
      try: () => RunConfigSchema.parse(value),
      catch: (cause) => designErrors.COMPOSITION_REFUSED({slot: 'nearness', detail: readDetail(cause)}),
    })
    if (parsed.tolerances !== undefined || parsed.band !== undefined)
      return yield* Effect.fail(designErrors.COMPOSITION_REFUSED({slot: 'nearness', detail: HELD_TOLERANCES}))
    return parsed
  })

export const readKnobs = (config: RunConfig): Effect.Effect<Knobs, DesignError> =>
  Effect.gen(function* read() {
    const strategies = designStrategies()
    const configured = yield* pairingOptions({pairing: config.pairing})
    const compositions = yield* compositionsFrom({strategies, configured})
    return {pairing: yield* pairingFrom({compositions, strategies}), chosen: readChosen(compositions)}
  })

export const runConfigured = (input: {readonly config: RunConfig; readonly directory: string}): Promise<RunRecord> =>
  Effect.runPromise(
    readKnobs(input.config).pipe(
      Effect.orDie,
      Effect.flatMap((knobs) =>
        Effect.promise(() =>
          baselineDesign({
            project: input.config.project,
            directory: input.directory,
            run: {
              route: input.config.target.route,
              design: input.config.target.design,
              by: 'bench',
              channels: CHANNELS,
              widths: input.config.target.widths ?? PAGE_WIDTHS,
            },
            knobs,
          }),
        ),
      ),
    ),
  )

const NOTHING = 0

const NOTHING_FOUND = -1

const GAP_MARK = '  gap '

const GAPS_HEADING = 'beneath this line the corpus harness states what no run of it can observe:'

export const printedRun = (record: RunRecord): readonly string[] => {
  const lines = formatRun(record).split('\n')
  const at = lines.findIndex((line) => line.startsWith(GAP_MARK))
  return at === NOTHING_FOUND ? lines : [...lines.slice(NOTHING, at), GAPS_HEADING, ...lines.slice(at)]
}

const countLine = (named: string, before: number, after: number): string =>
  `  ${named.padEnd(14)}${String(before)} -> ${String(after)}${before === after ? '' : ' moved'}`

const movedLine = (move: Move): string =>
  `  ${move.design}/${move.page} ${move.kind}: ${move.before ?? 'none'} -> ${move.after ?? 'none'}`

const rankLine = (base: RunRecord, challenger: RunRecord): string => {
  if (!sameReach(base.score.reach, challenger.score.reach))
    return 'rank: the two runs did not reach the same doors or vocabulary, so the key does not rank them; read the reach lines'
  const one = base.score.key
  const other = challenger.score.key
  if (one === null || other === null) return 'rank: a run reached no verdict at all, so there is no key to rank by'
  return `rank: ${other > one ? 'challenger' : other < one ? 'base' : 'neither'}, by ${Math.abs(other - one).toFixed(4)}`
}

export const printedDiff = (input: {readonly base: RunRecord; readonly challenger: RunRecord}): readonly string[] => {
  const {base, challenger} = input
  const moves = movedBetween(base, challenger)
  return [
    `base        key=${writtenRate(base.score.key)} decided=${writtenRate(base.score.decided)} agreed=${writtenRate(base.score.agreed)}`,
    `            reach ${writtenReach(base.score.reach)}`,
    `challenger  key=${writtenRate(challenger.score.key)} decided=${writtenRate(challenger.score.decided)} agreed=${writtenRate(challenger.score.agreed)}`,
    `            reach ${writtenReach(challenger.score.reach)}`,
    rankLine(base, challenger),
    '',
    'counts:',
    countLine('edges', base.edges, challenger.edges),
    countLine('matched', base.matched, challenger.matched),
    countLine('tentative', base.tentative, challenger.tentative),
    countLine('lost', base.lost, challenger.lost),
    countLine('orphan', base.orphan, challenger.orphan),
    countLine('violated', base.counts.much, challenger.counts.much),
    countLine('advisory', base.counts.noticeably, challenger.counts.noticeably),
    countLine('findings', base.findings.length, challenger.findings.length),
    '',
    `findings that moved: ${String(moves.length)} of ${String(new Set([...base.findings, ...challenger.findings].map((finding) => `${finding.design}|${finding.page}|${finding.kind}`)).size)}`,
    ...(moves.length === NOTHING ? ['  nothing moved'] : moves.map(movedLine)),
  ]
}
