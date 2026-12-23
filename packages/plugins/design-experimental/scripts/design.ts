import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {parseArgs} from 'node:util'
import {evlogLoggerLayer} from '@internal/log'
import {startLogger} from '@internal/log/server'
import {printedDiff, printedRun, readRunConfig, runConfigured, type RunConfig} from '../test/utils/design-knobs.js'
import {Effect} from 'effect'
import {emptyStoreFolder} from './store-folder.js'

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

const RUN_FOLDER = 'run'

const scratch = (config: RunConfig): string =>
  emptyStoreFolder({of: RUN_FOLDER, named: `${config.target.route}@${config.target.design.node}`})

const printOne = (file: string): Effect.Effect<readonly string[]> =>
  Effect.gen(function* one() {
    const config = yield* readConfigFile(file)
    const directory = scratch(config)
    return [...printedRun(yield* Effect.promise(() => runConfigured({config, directory}))), `kept under ${directory}`]
  })

const printAgainst = (base: string, challenger: string): Effect.Effect<readonly string[]> =>
  Effect.gen(function* against() {
    const one = yield* readConfigFile(base)
    const other = yield* readConfigFile(challenger)
    const directory = scratch(one)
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
      '',
      `kept under ${directory}, the base in base and the challenger in challenger`,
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
