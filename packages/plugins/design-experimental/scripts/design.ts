import {mkdtempSync, readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {parseArgs} from 'node:util'
import {evlogLoggerLayer} from '@internal/log'
import {startLogger} from '@internal/log/server'
import {printedDiff, printedRun, readRunConfig, runConfigured, type RunConfig} from '../test/utils/design-knobs.js'
import {Effect} from 'effect'

const USAGE = [
  'usage: pnpm run design <run.json> [<against.json>]',
  '',
  'The file names one target and the knobs to settle it with:',
  '',
  '  {"target": {"route": "/chal1-figma3", "design": {"file": "figma3-tagged-nodes", "node": "0:1"}},',
  '   "pairing": {"nearness": [{"use": "intersection-over-union"}]}}',
  '',
  'A slot the file leaves out runs the registered default. With a second file it prints what moved',
  'between the two: the score, the counts, and which findings appeared, went or changed verdict.',
].join('\n')

const readConfigFile = (file: string): Effect.Effect<RunConfig, never> =>
  readRunConfig(JSON.parse(readFileSync(file, 'utf8'))).pipe(Effect.orDie)

const scratch = (): string => mkdtempSync(join(tmpdir(), 'design-run-'))

const printOne = (file: string): Effect.Effect<readonly string[]> =>
  Effect.gen(function* one() {
    const config = yield* readConfigFile(file)
    return printedRun(yield* Effect.promise(() => runConfigured({config, directory: scratch()})))
  })

const printAgainst = (base: string, challenger: string): Effect.Effect<readonly string[]> =>
  Effect.gen(function* against() {
    const directory = scratch()
    const one = yield* readConfigFile(base)
    const other = yield* readConfigFile(challenger)
    const ran = yield* Effect.promise(() => runConfigured({config: one, directory: join(directory, 'base')}))
    const challenged = yield* Effect.promise(() =>
      runConfigured({config: other, directory: join(directory, 'challenger')}),
    )
    return [
      'base:',
      ...printedRun(ran).map((line) => `  ${line}`),
      '',
      'challenger:',
      ...printedRun(challenged).map((line) => `  ${line}`),
      '',
      ...printedDiff({base: ran, challenger: challenged}),
    ]
  })

const {positionals} = parseArgs({allowPositionals: true, options: {}})

const [file, against] = positionals

if (file === undefined) {
  process.exitCode = 1
  console.error(USAGE)
} else {
  startLogger('off', {redact: false})
  const printing = against === undefined ? printOne(file) : printAgainst(file, against)
  Effect.runPromise(
    printing.pipe(
      Effect.flatMap((lines) => Effect.sync(() => console.log(lines.join('\n')))),
      Effect.provide(evlogLoggerLayer()),
    ),
  ).catch((cause: unknown) => {
    process.exitCode = 1
    console.error(cause)
  })
}
