import {parseArgs} from 'node:util'
import {scoreRun} from './run.js'

const USAGE =
  'usage: node apps/spike-rig/src/s01/score/main.ts <runDir> [--cheapest-first <pin,pin>] [--corpus <dir>] [--sheets <dir>] [--variants <path>]'

export async function runScore(args: readonly string[]): Promise<number> {
  const {values, positionals} = parseArgs({
    args: [...args],
    options: {
      'cheapest-first': {type: 'string'},
      corpus: {type: 'string'},
      sheets: {type: 'string'},
      variants: {type: 'string'},
    },
    allowPositionals: true,
  })
  const [runDir] = positionals
  if (runDir === undefined || positionals.length !== 1) {
    process.stderr.write(`${USAGE}\n`)
    return 3
  }
  const outcome = await scoreRun({
    runDir,
    cheapestFirst: (values['cheapest-first'] ?? '').split(',').filter((pin) => pin !== ''),
    corpusDir: values.corpus,
    sheetsDir: values.sheets,
    variantsPath: values.variants,
  })
  const stream = outcome.code === 3 ? process.stderr : process.stdout
  stream.write(`${outcome.text}\n`)
  return outcome.code
}
