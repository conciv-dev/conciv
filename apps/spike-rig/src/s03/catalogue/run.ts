import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {runDemo} from './demo.js'
import {formatJsonl, intakeCsv, writeFileAtomic} from './intake.js'
import {readCatalogue, readGuardRecords} from './jsonl.js'
import {writePacket} from './packet.js'
import {describeUndecided, tallyGuard} from './tally.js'

const USAGE = [
  'usage:',
  '  cli.ts intake <csv> <out.jsonl>',
  '  cli.ts tally <catalogue.jsonl> <verdicts.jsonl>',
  '  cli.ts packet <catalogue.jsonl> <verdicts.jsonl> <imagesDir> <outDir>',
  '  cli.ts demo <fixturesDir> <runsDir> [runTag]',
].join('\n')

const EXIT = {ok: 0, fail: 1, usage: 2, undecided: 3}

function refuse(errors: readonly string[]): number {
  process.stderr.write(`${errors.join('\n')}\n`)
  return EXIT.fail
}

async function intake(csvPath: string, outPath: string): Promise<number> {
  const text = await readFile(csvPath, 'utf8').catch(() => undefined)
  if (text === undefined) return refuse([`cannot read ${csvPath}`])
  const result = intakeCsv(text)
  if (!result.ok) return refuse(result.errors)
  await writeFileAtomic(resolve(outPath), formatJsonl(result.rows))
  process.stdout.write(`ok ${result.rows.length} rows -> ${resolve(outPath)}\n`)
  return EXIT.ok
}

async function tally(cataloguePath: string, verdictsPath: string): Promise<number> {
  const [rows, records] = await Promise.all([readCatalogue(cataloguePath), readGuardRecords(verdictsPath)])
  if (!rows.ok) return refuse(rows.errors)
  if (!records.ok) return refuse(records.errors)
  const outcome = tallyGuard(rows.values, records.values)
  process.stdout.write(`${JSON.stringify(outcome)}\n`)
  if (outcome.status === 'undecided') {
    process.stderr.write(`${describeUndecided(outcome)}\n`)
    return EXIT.undecided
  }
  return outcome.pass ? EXIT.ok : EXIT.fail
}

async function packet(args: readonly string[]): Promise<number> {
  const [cataloguePath = '', verdictsPath = '', imagesIn = '', outDir = ''] = args
  const [rows, records] = await Promise.all([readCatalogue(cataloguePath), readGuardRecords(verdictsPath)])
  if (!rows.ok) return refuse(rows.errors)
  if (!records.ok) return refuse(records.errors)
  const result = await writePacket(
    {rows: rows.values, records: records.values, imagesIn: resolve(imagesIn)},
    resolve(outDir),
  )
  if (!result.ok) return refuse(result.errors)
  process.stdout.write(`ok ${rows.values.length} requests -> ${resolve(outDir)}\n`)
  return EXIT.ok
}

async function demo(fixturesDir: string, runsDir: string, runTag: string): Promise<number> {
  const result = await runDemo({fixturesDir: resolve(fixturesDir), runsDir, runTag, now: new Date()})
  if (!result.ok) return refuse(result.messages)
  process.stdout.write(`${result.runDir}\n${result.messages.join('\n')}\nvalidate-run ok\n`)
  return EXIT.ok
}

const COMMANDS: Record<string, {arity: number[]; run: (args: readonly string[]) => Promise<number>}> = {
  intake: {arity: [2], run: ([csv = '', out = '']) => intake(csv, out)},
  tally: {arity: [2], run: ([catalogue = '', verdicts = '']) => tally(catalogue, verdicts)},
  packet: {arity: [4], run: packet},
  demo: {arity: [2, 3], run: ([fixtures = '', runs = '', tag = '0.31']) => demo(fixtures, runs, tag)},
}

export function runCatalogue(args: readonly string[]): Promise<number> {
  const [name = '', ...rest] = args
  const command = COMMANDS[name]
  if (command === undefined || !command.arity.includes(rest.length)) {
    process.stderr.write(`${USAGE}\n`)
    return Promise.resolve(EXIT.usage)
  }
  return command.run(rest)
}
