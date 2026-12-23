import {mkdtempSync, readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {parseArgs} from 'node:util'
import {evlogLoggerLayer} from '@internal/log'
import {startLogger} from '@internal/log/server'
import {Effect} from 'effect'
import {readKnobs, readRunConfig} from '../test/utils/design-knobs.js'
import {
  gradedAgainst,
  LABELLED_PLAYGROUND,
  printedGrade,
  readJudgement,
  realSpan,
  type GradedRun,
} from '../test/utils/grade/grade.js'
import {
  GRADE_RATCHET,
  ratchetFailures,
  readRatchet,
  readReached,
  reachedBy,
  tightenedBy,
  writeRatchet,
} from '../test/utils/grade/ratchet.js'
import {askedThroughTools} from '../test/utils/grade/through-tools.js'
import {PLAYGROUND_PAIRS, type PlaygroundPair} from '../test/utils/playground/playground-pair.js'

const USAGE = [
  'usage: pnpm run grade [--tighten] [<knobs.json>]',
  '',
  'It asks design_get and then design_check for each of the four playground pairs, the way an agent asks',
  'them, and scores the departures the tools answer with against the judgement a person wrote in',
  `docs/design-playground-measured-2026-12-22.md, transcribed in test/fixtures/graded/${LABELLED_PLAYGROUND}.`,
  '',
  'Where a finding names both sides outright \u2014 a typeface the design states against the stack the page asks for, or',
  'the words a design says against the words the page renders \u2014 the grade reads the verdict from those two facts and',
  'prints them beside it. Where the finding names one side only, it stays unaccounted for a person to judge and is',
  'never guessed into real.',
  '',
  'The pairs settle from the recordings in test/fixtures/playground, so nothing live is reached, and the',
  'input and the answer of each call go through the tools\u2019 own schemas: a required input, a refusal or a',
  'changed answer fails the grade rather than being read around.',
  '',
  'With a file it reads the pairing slots out of it, the way pnpm run design does:',
  '',
  '  {"pairing": {"nearness": [{"use": "intersection-over-union"}]}}',
  '',
  `It then holds the grade to the bar recorded in test/fixtures/graded/${GRADE_RATCHET}: real may never fall and`,
  'false may never rise. Wrong node and unaccounted are recorded for a person to judge, not gated. With --tighten,',
  'a run that does better rewrites that file, so the bar only ever tightens.',
].join('\n')

const scratch = (): string => mkdtempSync(join(tmpdir(), 'design-grade-'))

const readKnobsFile = (file: string | undefined): unknown =>
  file === undefined ? {} : JSON.parse(readFileSync(file, 'utf8'))

type Asked = {readonly run: GradedRun; readonly said: string}

const askedPair = (input: {readonly pair: PlaygroundPair; readonly knobs: unknown}): Effect.Effect<Asked, Error> =>
  Effect.gen(function* ask() {
    const config = yield* readRunConfig({
      ...(typeof input.knobs === 'object' && input.knobs !== null ? input.knobs : {}),
      target: {route: input.pair.route, design: input.pair.design},
    })
    const knobs = yield* readKnobs(config)
    const answers = yield* askedThroughTools({
      pair: input.pair,
      directory: scratch(),
      pairing: knobs.pairing,
      chosen: knobs.chosen,
    })
    return {
      run: {
        route: input.pair.route,
        width: input.pair.width,
        departures: answers.check.departures,
        pictures: answers.check.pictures,
        compared: answers.check.pixels.compared,
      },
      said: `  ${input.pair.route}@${String(input.pair.width)} design_get ${answers.get.regions.map((one) => one.verdict).join(', ')} by ${answers.get.served === null ? 'a recording, which names no door' : answers.get.served.door}, design_check ${answers.check.verdict}, unserved ${String(answers.get.unserved.length)}, unreached ${String(answers.get.unreached.length)}`,
    }
  })

const today = (): string => new Date().toISOString().slice(0, 'yyyy-mm-dd'.length)

const graded = (input: {readonly knobs: unknown; readonly tighten: boolean}): Effect.Effect<readonly string[], Error> =>
  Effect.gen(function* grade() {
    const judgement = yield* readJudgement(LABELLED_PLAYGROUND)
    const ratchet = yield* readRatchet(GRADE_RATCHET)
    const asked: Asked[] = []
    for (const pair of PLAYGROUND_PAIRS) asked.push(yield* askedPair({pair, knobs: input.knobs}))
    const scored = gradedAgainst({judgement, runs: asked.map((one) => one.run)})
    const moved = ratchetFailures({ratchet, grade: scored})
    const tightening = moved.length === 0 ? tightenedBy({ratchet, grade: scored, tightened: today()}) : null
    if (input.tighten && tightening !== null) yield* writeRatchet({file: GRADE_RATCHET, ratchet: tightening.ratchet})
    if (moved.length > 0) yield* Effect.sync(() => (process.exitCode = 1))
    return [
      'asked through the tools, design_get then design_check, one pair at a time:',
      ...asked.map((one) => one.said),
      '',
      ...printedGrade(scored),
      '',
      `the ratchet records ${readReached(ratchet.best)}, and this run reads ${readReached(reachedBy(scored))}`,
      `the most of that real, once the ambiguous family the judgement split without naming which is folded in: real.most ${String(realSpan(scored).most)}`,
      ...moved.map((one) => `  ${one}`),
      ...(tightening === null
        ? []
        : [
            input.tighten
              ? `  tightened, because ${tightening.said.join(' and ')}`
              : `  this run does better: ${tightening.said.join(' and ')}, which pnpm run grade --tighten records`,
          ]),
    ]
  })

const {positionals, values} = parseArgs({allowPositionals: true, options: {tighten: {type: 'boolean'}}})

const [file] = positionals

if (file === '--help') {
  console.log(USAGE)
} else {
  startLogger('off', {redact: false})
  Effect.runPromise(
    graded({knobs: readKnobsFile(file), tighten: values.tighten === true}).pipe(
      Effect.flatMap((lines) => Effect.sync(() => console.log(lines.join('\n')))),
      Effect.provide(evlogLoggerLayer()),
    ),
  ).catch((cause: unknown) => {
    process.exitCode = 1
    console.error(cause)
  })
}
