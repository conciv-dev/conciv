import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {clearVerdicts} from './clear.js'
import {scoreRun} from './run.js'

const USAGE =
  'usage: node apps/spike-rig/src/s01/score/main.ts <runDir> [--cheapest-first <pin,pin>] [--corpus <dir>] [--sheets <dir>] [--variants <path>]'

function parse(args: readonly string[]) {
  return parseArgs({
    args: [...args],
    options: {
      'cheapest-first': {type: 'string'},
      corpus: {type: 'string'},
      sheets: {type: 'string'},
      variants: {type: 'string'},
    },
    allowPositionals: true,
  })
}

function refuseUsage(args: readonly string[]): number {
  const runDir = args.find((arg) => !arg.startsWith('-'))
  if (runDir !== undefined && existsSync(resolve(runDir))) clearVerdicts(resolve(runDir))
  return 4
}

export async function runScore(args: readonly string[]): Promise<number> {
  let parsed
  try {
    parsed = parse(args)
  } catch (error) {
    process.stderr.write(`ERROR\n  ${error instanceof Error ? error.message : String(error)}\n`)
    return refuseUsage(args)
  }
  const {values, positionals} = parsed
  const [runDir] = positionals
  if (runDir === undefined || positionals.length !== 1) {
    process.stderr.write(`${USAGE}\n`)
    return refuseUsage(args)
  }
  const outcome = await scoreRun({
    runDir,
    cheapestFirst: (values['cheapest-first'] ?? '').split(',').filter((pin) => pin !== ''),
    corpusDir: values.corpus,
    sheetsDir: values.sheets,
    variantsPath: values.variants,
  })
  const stream = outcome.code >= 3 ? process.stderr : process.stdout
  stream.write(`${outcome.text}\n`)
  return outcome.code
}
