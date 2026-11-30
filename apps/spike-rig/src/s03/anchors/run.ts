import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {buildAuditSheet} from './audit.js'
import {runDemo} from './demo.js'
import {DEFAULT_RUNTIME_FILE, snapshotPage, undecidedReason, withContext} from './loader.js'
import {readSiteOps, reresolveSite} from './reresolve.js'
import {parseJsonl, summarise, toJsonl} from './records.js'

const EXIT_USAGE = 64
const EXIT_UNDECIDED = 2
const DEFAULT_SEED = 1

const USAGE = [
  'usage:',
  '  cli.ts snapshot <localTarget> <out.mhtml>',
  '  cli.ts reresolve --ops <ops.json> --day0 <localTarget> --dayN <localTarget> --out <records.jsonl> [--runtime <file>]',
  '  cli.ts audit-sheet <records.jsonl> <out.csv> --seed <int>',
  '  cli.ts demo --fixtures <dir> --runs-dir <dir> [--run-tag <tag>] [--seed <int>] [--runtime <file>]',
].join('\n')

function flagValue(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  return index < 0 ? undefined : args[index + 1]
}

function positionals(args: readonly string[]): string[] {
  return args.filter((arg, index) => !arg.startsWith('--') && !(args[index - 1] ?? '').startsWith('--'))
}

function readSeed(args: readonly string[]): number {
  const seed = Number(flagValue(args, '--seed') ?? DEFAULT_SEED)
  if (!Number.isInteger(seed)) throw new Error('--seed must be an integer')
  return seed
}

function usage(): number {
  process.stderr.write(`${USAGE}\n`)
  return EXIT_USAGE
}

async function snapshot(args: readonly string[]): Promise<number> {
  const [target, out] = positionals(args)
  if (target === undefined || out === undefined) return usage()
  const saved = await withContext((context) => snapshotPage(context, target, resolve(out)))
  process.stdout.write(`${JSON.stringify(saved)}\n`)
  return 0
}

async function reresolve(args: readonly string[]): Promise<number> {
  const ops = flagValue(args, '--ops')
  const day0Target = flagValue(args, '--day0')
  const dayNTarget = flagValue(args, '--dayN')
  const out = flagValue(args, '--out')
  if (ops === undefined || day0Target === undefined || dayNTarget === undefined || out === undefined) return usage()
  const site = await readSiteOps(resolve(ops))
  const runtimeFile = flagValue(args, '--runtime') ?? DEFAULT_RUNTIME_FILE
  const records = await withContext((context) => reresolveSite(context, {site, day0Target, dayNTarget, runtimeFile}))
  await mkdir(dirname(resolve(out)), {recursive: true})
  await writeFile(resolve(out), toJsonl(records))
  process.stdout.write(`${JSON.stringify(summarise(records))}\n`)
  return 0
}

async function auditSheet(args: readonly string[]): Promise<number> {
  const [recordsFile, out] = positionals(args)
  if (recordsFile === undefined || out === undefined) return usage()
  const records = parseJsonl(await readFile(resolve(recordsFile), 'utf8'))
  const outcome = buildAuditSheet(records, readSeed(args))
  if (outcome.kind === 'undecided') {
    process.stderr.write(`${outcome.reason}\n`)
    return EXIT_UNDECIDED
  }
  await mkdir(dirname(resolve(out)), {recursive: true})
  await writeFile(resolve(out), outcome.csv)
  process.stdout.write(`${JSON.stringify({rows: outcome.rows, wrongElementRows: outcome.wrongElementRows})}\n`)
  return 0
}

async function demo(args: readonly string[]): Promise<number> {
  const fixtures = flagValue(args, '--fixtures')
  const runsDir = flagValue(args, '--runs-dir')
  if (fixtures === undefined || runsDir === undefined) return usage()
  return runDemo({
    fixtures,
    runsDir,
    runTag: flagValue(args, '--run-tag') ?? '0.56',
    seed: readSeed(args),
    runtimeFile: flagValue(args, '--runtime') ?? DEFAULT_RUNTIME_FILE,
  })
}

async function dispatch(args: readonly string[]): Promise<number> {
  const [command, ...rest] = args
  if (command === 'snapshot') return snapshot(rest)
  if (command === 'reresolve') return reresolve(rest)
  if (command === 'audit-sheet') return auditSheet(rest)
  if (command === 'demo') return demo(rest)
  return usage()
}

export async function runAnchors(args: readonly string[]): Promise<number> {
  try {
    return await dispatch(args)
  } catch (error) {
    const reason = undecidedReason(error)
    if (reason !== undefined) {
      process.stderr.write(`UNDECIDED: ${reason}\n`)
      return EXIT_UNDECIDED
    }
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }
}
