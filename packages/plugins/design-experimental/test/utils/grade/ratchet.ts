import {readFile, writeFile} from 'node:fs/promises'
import {Effect} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../../../src/errors/errors.js'
import {fixturesAt} from '../corpus/corpus.js'
import {PLAYGROUND_PAIRS} from '../playground/playground-pair.js'
import {
  gradedAgainst,
  LABELLED_PLAYGROUND,
  readJudgement,
  type Grade,
  type GradedRun,
  type Named,
  type RunGrade,
} from './grade.js'
import {askedThroughTools} from './through-tools.js'

const BestSchema = z.strictObject({
  real: z.number().int().nonnegative(),
  wrongNode: z.number().int().nonnegative(),
  false: z.number().int().nonnegative(),
  unaccounted: z.number().int().nonnegative(),
})

const RatchetSchema = z.strictObject({
  ratchet: z.strictObject({
    judgement: z.string().min(1),
    tightened: z.string().min(1),
    note: z.string().min(1),
  }),
  best: BestSchema,
})

export type Ratchet = z.infer<typeof RatchetSchema>

export type Reached = {
  readonly real: number
  readonly wrongNode: number
  readonly false: number
  readonly unaccounted: number
}

export const GRADE_RATCHET = 'ratchet.json'

const RATCHET_UNDER = 'test/fixtures/graded/'

const ratchetDirectory = fixturesAt(RATCHET_UNDER)

const NONE = 0

const readDetail = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

export const readRatchet = (file: string): Effect.Effect<Ratchet, DesignError> =>
  Effect.tryPromise({
    try: async () => RatchetSchema.parse(JSON.parse(await readFile(ratchetDirectory + file, 'utf8'))),
    catch: (cause) => designErrors.UNPARSED({file, detail: readDetail(cause)}),
  })

export const writeRatchet = (input: {readonly file: string; readonly ratchet: Ratchet}): Effect.Effect<void> =>
  Effect.promise(async () =>
    writeFile(ratchetDirectory + input.file, `${JSON.stringify(input.ratchet, null, 2)}\n`, 'utf8'),
  )

const summed = (runs: readonly RunGrade[], of: (run: RunGrade) => number): number =>
  runs.reduce((held, run) => held + of(run), NONE)

export const reachedBy = (grade: Grade): Reached => ({
  real: summed(grade.runs, (run) => run.real),
  wrongNode: summed(grade.runs, (run) => run.wrongNode),
  false: summed(grade.runs, (run) => run.false),
  unaccounted: summed(grade.runs, (run) => run.unaccounted.length),
})

const namedWith = (grade: Grade, pick: (run: RunGrade) => readonly Named[]): readonly string[] =>
  grade.runs.flatMap((run) =>
    pick(run).map((one) => `${one.design} ${one.kind} at ${run.route}@${String(run.width)} (${one.place})`),
  )

const labelled = (named: Named['label']) => (run: RunGrade) => run.reported.filter((one) => one.label === named)

const goneAs = (named: Named['label']) => (run: RunGrade) => run.gone.filter((one) => one.label === named)

export const readReached = (reached: Reached): string =>
  `real ${String(reached.real)}, wrong node ${String(reached.wrongNode)}, false ${String(reached.false)}, unaccounted ${String(reached.unaccounted)}`

export const ratchetFailures = (input: {readonly ratchet: Ratchet; readonly grade: Grade}): readonly string[] => {
  const reached = reachedBy(input.grade)
  const best = input.ratchet.best
  const moved: string[] = []
  if (reached.real < best.real)
    moved.push(
      `${String(best.real - reached.real)} real findings are no longer reported, ${String(reached.real)} against the ${String(best.real)} the ratchet records, and a change that buys silence with truth fails; ${String(summed(input.grade.runs, (run) => run.derivedReal))} of the real still reported were settled from the two sides the finding states rather than from a label, so a fall the names below do not account for is a finding the evidence settled and this run no longer reports: ${namedWith(input.grade, goneAs('real')).join('; ')}`,
    )
  if (reached.false > best.false)
    moved.push(
      `${String(reached.false - best.false)} more false findings are reported than the ratchet records, ${String(reached.false)} against ${String(best.false)}, of which ${String(summed(input.grade.runs, (run) => run.derivedFalse))} were settled from the two sides the finding states rather than from a label, and the false side only falls: ${namedWith(input.grade, labelled('false')).join('; ')}`,
    )
  return moved
}

export type Tightening = {readonly ratchet: Ratchet; readonly said: readonly string[]}

export const tightenedBy = (input: {
  readonly ratchet: Ratchet
  readonly grade: Grade
  readonly tightened: string
}): Tightening | null => {
  const reached = reachedBy(input.grade)
  const best = input.ratchet.best
  if (ratchetFailures(input).length > NONE) return null
  const said = [
    ...(reached.real > best.real ? [`real rises from ${String(best.real)} to ${String(reached.real)}`] : []),
    ...(reached.false < best.false ? [`false falls from ${String(best.false)} to ${String(reached.false)}`] : []),
    ...(reached.wrongNode === best.wrongNode
      ? []
      : [`wrong node reads ${String(reached.wrongNode)} where it recorded ${String(best.wrongNode)}`]),
    ...(reached.unaccounted === best.unaccounted
      ? []
      : [
          `unaccounted reads ${String(reached.unaccounted)} where it recorded ${String(best.unaccounted)}, for a person to judge`,
        ]),
  ]
  return said.length === NONE
    ? null
    : {
        ratchet: {
          ratchet: {...input.ratchet.ratchet, tightened: input.tightened},
          best: {
            real: reached.real,
            wrongNode: reached.wrongNode,
            false: reached.false,
            unaccounted: reached.unaccounted,
          },
        },
        said,
      }
}

export type HeldToTheRatchet = {
  readonly unsettled: readonly string[]
  readonly moved: readonly string[]
  readonly uncompared: readonly string[]
  readonly pictured: number
  readonly sided: number
  readonly reads: string
}

export const heldToTheRatchet = (scratch: () => string): Effect.Effect<HeldToTheRatchet, DesignError | Error> =>
  Effect.gen(function* hold() {
    const judgement = yield* readJudgement(LABELLED_PLAYGROUND)
    const ratchet = yield* readRatchet(GRADE_RATCHET)
    const runs: GradedRun[] = []
    for (const pair of PLAYGROUND_PAIRS) {
      const answers = yield* askedThroughTools({pair, directory: scratch()})
      runs.push({
        route: pair.route,
        width: pair.width,
        departures: answers.check.departures,
        pictures: answers.check.pictures,
        compared: answers.check.pixels.compared,
      })
    }
    const grade = gradedAgainst({judgement, runs})
    const moved = ratchetFailures({ratchet, grade})
    return {
      unsettled: grade.unsettled,
      moved,
      uncompared: runs.filter((run) => run.compared === null).map((run) => `${run.route}@${String(run.width)}`),
      pictured: summed(grade.runs, (run) => run.pictured),
      sided: summed(grade.runs, (run) => run.sided),
      reads: [
        `the grade reads ${readReached(reachedBy(grade))} where the ratchet records ${readReached(ratchet.best)}`,
        ...moved,
      ].join('\n'),
    }
  })
