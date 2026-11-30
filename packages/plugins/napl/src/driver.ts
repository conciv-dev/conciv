import {execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {mkdir, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {z} from 'zod'
import {AttributionClaimSchema, type AttributionClaim} from './contracts/tools.js'

const NAPL_TARGET = 'typescript'
export const NAPL_TMP_DIR = '.napl-tmp'
export const DEFAULT_TIMEOUT_MS = 60_000

export const NAPL_OUTCOMES = [
  'success',
  'initialized',
  'already_initialized',
  'staged',
  'would-stage',
  'plan',
  'applied',
  'installed',
  'usage',
  'stale-input',
  'base-output-changed',
  'write-conflict',
  'lock-contended',
  'invalid-candidate',
  'invalid-receipt',
  'mapping-integrity',
  'resource-limit',
  'unsupported-version',
  'store-integrity',
  'io-error',
  'edit-mismatch',
  'reference-unresolvable',
  'prompt-invalid',
  'query-error',
  'prompt-error',
  'prompt-stale',
  'check-usage',
  'blocked',
  'prerequisite',
] as const

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024
const SAFE_FILE = /^[^\s\\]+$/u
const OutcomeSchema = z.looseObject({outcome: z.string().min(1)})
const CommitOutcomesSchema = z.looseObject({outcomes: z.array(OutcomeSchema).min(1)})
const NotesSchema = z.looseObject({
  outcomes: z.array(z.looseObject({report: z.looseObject({transition: z.string().optional()}).optional()})).optional(),
})
const StatusSchema = z.looseObject({head: z.string().nullable()})

export type NaplResult = {
  argv: string[]
  exitCode: number
  stdout: string
  stderr: string
  json?: unknown
  naplOutcome?: string
  ms: number
}

export type NaplAddInput = {module: string; attribution: AttributionClaim[]; check: boolean}

export type NaplDriver = {
  init(): Promise<NaplResult>
  status(): Promise<NaplResult>
  add(a: NaplAddInput): Promise<NaplResult>
  commit(a?: {message?: string}): Promise<NaplResult>
  notesAdd(a: {ref: string; json: unknown}): Promise<NaplResult>
  restore(a: {target: 'typescript'; apply: boolean}): Promise<NaplResult>
  show(ref?: string): Promise<NaplResult>
  catFile(hash: string): Promise<NaplResult>
  query(args: string[]): Promise<NaplResult>
  blame(file: string): Promise<NaplResult>
  head(): Promise<string | null>
}

export type NaplDriverOptions = {bin: string; cwd: string; timeoutMs?: number}

export function isSafeClaimFile(file: string): boolean {
  if (!SAFE_FILE.test(file) || file.startsWith('/')) return false
  return file.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')
}

function readJson(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed
  } catch {
    return undefined
  }
}

function readOutcome(json: unknown): string | undefined {
  const direct = OutcomeSchema.safeParse(json)
  if (direct.success) return direct.data.outcome
  const installed = CommitOutcomesSchema.safeParse(json)
  if (!installed.success) return undefined
  return (installed.data.outcomes.find((entry) => entry.outcome !== 'success') ?? installed.data.outcomes[0])?.outcome
}

function describeStart(bin: string, argv: string[], error: Error & {code?: unknown; killed?: boolean}): Error {
  if (error.killed === true) return new Error(`napl ${argv.join(' ')} was killed after its timeout`, {cause: error})
  return new Error(`napl could not run (${bin}): ${String(error.code ?? error.message)}`, {cause: error})
}

function execute(options: Required<NaplDriverOptions>, argv: string[]): Promise<NaplResult> {
  const started = performance.now()
  return new Promise((resolve, reject) => {
    const child = execFile(
      options.bin,
      argv,
      {cwd: options.cwd, shell: false, timeout: options.timeoutMs, maxBuffer: MAX_OUTPUT_BYTES, encoding: 'utf8'},
      (error, stdout, stderr) => {
        const exitCode = error === null ? 0 : error.code
        if (typeof exitCode !== 'number') {
          return reject(describeStart(options.bin, argv, error ?? new Error('napl ended without an exit code')))
        }
        const json = readJson(stdout) ?? readJson(stderr)
        const outcome = readOutcome(json)
        resolve({
          argv,
          exitCode,
          stdout,
          stderr,
          ...(json === undefined ? {} : {json}),
          ...(outcome === undefined ? {} : {naplOutcome: outcome}),
          ms: Math.round(performance.now() - started),
        })
      },
    )
    child.stdin?.end()
  })
}

function renderAttribution(module: string, claims: AttributionClaim[]): string {
  const entries = claims.flatMap((claim) => [
    `  - promptLines: [${claim.promptLines[0]}, ${claim.promptLines[1]}]`,
    `    file: ${JSON.stringify(claim.file)}`,
    `    lines: [${claim.lines[0]}, ${claim.lines[1]}]`,
    `    direction: ${JSON.stringify(claim.direction)}`,
    ...(claim.note === undefined ? [] : [`    note: ${JSON.stringify(claim.note)}`]),
  ])
  return [
    `module: ${JSON.stringify(module)}`,
    `target: ${JSON.stringify(NAPL_TARGET)}`,
    'stale: false',
    'entries:',
    ...entries,
    '',
  ].join('\n')
}

function checkedClaims(claims: AttributionClaim[]): AttributionClaim[] {
  return claims.map((claim) => {
    const parsed = AttributionClaimSchema.parse(claim)
    if (!isSafeClaimFile(parsed.file))
      throw new TypeError(`attribution file must be relative with no "..": ${parsed.file}`)
    return parsed
  })
}

async function withAttribution<T>(
  cwd: string,
  module: string,
  claims: AttributionClaim[],
  run: (flags: string[]) => Promise<T>,
): Promise<T> {
  if (claims.length === 0) return run([])
  const name = `attribution-${randomUUID()}.yaml`
  const file = join(cwd, NAPL_TMP_DIR, name)
  await mkdir(join(cwd, NAPL_TMP_DIR), {recursive: true})
  await writeFile(file, renderAttribution(module, claims), 'utf8')
  try {
    return await run(['--attribution', join(NAPL_TMP_DIR, name)])
  } finally {
    await rm(file, {force: true})
  }
}

export function createNaplDriver(opts: NaplDriverOptions): NaplDriver {
  const options = {...opts, timeoutMs: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS}
  const run = (argv: string[]) => execute(options, argv)

  async function head(): Promise<string | null> {
    const status = await run(['status', NAPL_TARGET])
    const parsed = StatusSchema.safeParse(status.json)
    if (status.exitCode !== 0 || !parsed.success) {
      throw new Error(
        `napl status failed (${status.naplOutcome ?? status.exitCode}): ${status.stdout || status.stderr}`,
      )
    }
    return parsed.data.head
  }

  async function commit(a?: {message?: string}): Promise<NaplResult> {
    const result = await run(['commit'])
    if (a?.message === undefined || result.exitCode !== 0) return result
    const transitions = NotesSchema.safeParse(result.json).data?.outcomes?.flatMap((outcome) =>
      outcome.report?.transition === undefined ? [] : [outcome.report.transition],
    )
    await Promise.all((transitions ?? []).map((ref) => run(['notes', 'add', '--to', ref, '--note', a.message ?? ''])))
    return result
  }

  return {
    init: () => run(['init']),
    status: () => run(['status', NAPL_TARGET]),
    add: async ({module, attribution, check}) =>
      withAttribution(options.cwd, module, checkedClaims(attribution), (flags) =>
        run(['add', '--module', module, '--target', NAPL_TARGET, ...(check ? ['--check'] : []), ...flags]),
      ),
    commit,
    notesAdd: ({ref, json}) => run(['notes', 'add', '--to', ref, '--note', JSON.stringify(json)]),
    restore: ({target, apply}) => run(['restore', target, ...(apply ? ['--apply'] : [])]),
    show: async (ref) => {
      const object = ref ?? (await head())
      return run(object === null ? ['show'] : ['show', object])
    },
    catFile: (hash) => run(['cat-file', hash]),
    query: (args) => run(['q', ...args]),
    blame: (file) => run(['blame', file]),
    head,
  }
}
