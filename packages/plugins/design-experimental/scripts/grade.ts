import {mkdtempSync, readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {parseArgs} from 'node:util'
import {evlogLoggerLayer} from '@internal/log'
import {startLogger} from '@internal/log/server'
import {Effect} from 'effect'
import {
  gradedAgainst,
  LABELLED_PLAYGROUND,
  printedGrade,
  readJudgement,
  type GradedRun,
} from '../test/utils/grade/grade.js'
import {readRunConfig, runConfigured} from '../test/utils/design-knobs.js'
import {PLAYGROUND_PAIRS} from '../test/utils/playground/playground-pair.js'

const USAGE = [
  'usage: pnpm run grade [<knobs.json>]',
  '',
  'It settles the four playground pairs from their recordings and scores what they report against the',
  'judgement a person wrote in docs/design-playground-measured-2026-12-22.md, transcribed in',
  `test/fixtures/graded/${LABELLED_PLAYGROUND}.`,
  '',
  'With a file it reads the pairing slots out of it, the way pnpm run design does, so the same grade can',
  'be read at another knob:',
  '',
  '  {"pairing": {"nearness": [{"use": "intersection-over-union"}]}}',
].join('\n')

const readKnobs = (file: string | undefined): unknown =>
  file === undefined ? {} : JSON.parse(readFileSync(file, 'utf8'))

const scratch = (): string => mkdtempSync(join(tmpdir(), 'design-grade-'))

const settledPairs = (knobs: unknown): Effect.Effect<readonly GradedRun[]> =>
  Effect.gen(function* settle() {
    const held: GradedRun[] = []
    for (const pair of PLAYGROUND_PAIRS) {
      const config = yield* readRunConfig({
        ...(typeof knobs === 'object' && knobs !== null ? knobs : {}),
        target: {route: pair.route, design: pair.design, widths: [pair.width]},
      }).pipe(Effect.orDie)
      const record = yield* Effect.promise(() => runConfigured({config, directory: scratch()}))
      held.push({route: pair.route, width: pair.width, departures: record.departures})
    }
    return held
  })

const graded = (knobs: unknown): Effect.Effect<readonly string[]> =>
  Effect.gen(function* grade() {
    const judgement = yield* readJudgement(LABELLED_PLAYGROUND).pipe(Effect.orDie)
    return printedGrade(gradedAgainst({judgement, runs: yield* settledPairs(knobs)}))
  })

const {positionals} = parseArgs({allowPositionals: true, options: {}})

const [file] = positionals

if (file === '--help') {
  console.log(USAGE)
} else {
  startLogger('off', {redact: false})
  Effect.runPromise(
    graded(readKnobs(file)).pipe(
      Effect.flatMap((lines) => Effect.sync(() => console.log(lines.join('\n')))),
      Effect.provide(evlogLoggerLayer()),
    ),
  ).catch((cause: unknown) => {
    process.exitCode = 1
    console.error(cause)
  })
}
