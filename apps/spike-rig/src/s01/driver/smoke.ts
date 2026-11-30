import {existsSync} from 'node:fs'
import {mkdtemp, readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {basename, dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {z} from 'zod'
import {checkRunLogs} from './check.js'
import {liveEngines} from './live-engine.js'
import {PathSegmentSchema} from './records.js'
import {runVariant, type VariantPrompt} from './run-variant.js'
import {DEFAULT_TURN_TIMEOUT_MS} from './session.js'

const SMOKE_HOLD = 'H-01'

export type SmokeIo = {out: (text: string) => void; err: (text: string) => void}

export type SmokeArgs = {
  runDir: string
  pin: string
  prompts: string
  captures?: string
  turnTimeoutMs: number
  grants: string[]
}

const PromptLineSchema = z.looseObject({
  promptId: z.string().min(1),
  variantId: PathSegmentSchema,
  turnIndex: z.number().int().min(1),
  siteKey: PathSegmentSchema,
  text: z.string().min(1),
})

type SmokePrompt = z.infer<typeof PromptLineSchema>

const TurnTimeoutSchema = z.coerce.number().int().min(1)

function parseTurnTimeout(value: string | undefined): number {
  if (value === undefined) return DEFAULT_TURN_TIMEOUT_MS
  const parsed = TurnTimeoutSchema.safeParse(value)
  if (!parsed.success) throw new Error('smoke --turn-timeout-ms must be a whole number of milliseconds, at least 1')
  return parsed.data
}

export function parseSmokeArgs(args: readonly string[]): SmokeArgs {
  const {values, positionals} = parseArgs({
    args: [...args],
    allowPositionals: true,
    strict: true,
    options: {
      pin: {type: 'string'},
      prompts: {type: 'string'},
      captures: {type: 'string'},
      'turn-timeout-ms': {type: 'string'},
      grant: {type: 'string', multiple: true},
    },
  })
  const [runDir, ...extra] = positionals
  if (runDir === undefined || extra.length > 0) throw new Error('smoke takes exactly one <runDir>')
  const pin = PathSegmentSchema.safeParse(values.pin)
  if (!pin.success) throw new Error(`smoke needs --pin <model>: ${pin.error.issues[0]?.message ?? 'invalid'}`)
  if (values.prompts === undefined || values.prompts === '') throw new Error('smoke needs --prompts <smoke-v1.jsonl>')
  return {
    runDir: resolve(runDir),
    pin: pin.data,
    prompts: resolve(values.prompts),
    ...(values.captures === undefined ? {} : {captures: resolve(values.captures)}),
    turnTimeoutMs: parseTurnTimeout(values['turn-timeout-ms']),
    grants: values.grant ?? [],
  }
}

type PromptRead = {prompts: SmokePrompt[]; errors: string[]}

function parsePromptRow(row: string, line: number): {prompt?: SmokePrompt; errors: string[]} {
  try {
    const parsed = PromptLineSchema.safeParse(JSON.parse(row))
    if (parsed.success) return {prompt: parsed.data, errors: []}
    return {errors: parsed.error.issues.map((issue) => `prompts:${line}: ${issue.path.join('.')}: ${issue.message}`)}
  } catch {
    return {errors: [`prompts:${line}: not JSON`]}
  }
}

async function readPrompts(path: string): Promise<PromptRead> {
  const rows = (await readFile(path, 'utf8'))
    .split('\n')
    .map((row, index) => ({row, line: index + 1}))
    .filter(({row}) => row.trim() !== '')
    .map(({row, line}) => parsePromptRow(row, line))
  return {
    prompts: rows.flatMap((row) => (row.prompt === undefined ? [] : [row.prompt])),
    errors: rows.flatMap((row) => row.errors),
  }
}

function groupByVariant(prompts: readonly SmokePrompt[]): Map<string, VariantPrompt[]> {
  return prompts.reduce((groups, prompt) => {
    const entry = {promptId: prompt.promptId, turnIndex: prompt.turnIndex, siteKey: prompt.siteKey, text: prompt.text}
    return new Map(groups).set(prompt.variantId, [...(groups.get(prompt.variantId) ?? []), entry])
  }, new Map<string, VariantPrompt[]>())
}

function overlayPackageDir(): string {
  return dirname(dirname(fileURLToPath(import.meta.resolve('@internal/overlay'))))
}

function requireNaplBin(): string {
  const bin = process.env.NAPL_BIN ?? ''
  if (!existsSync(bin)) throw new Error('NAPL_BIN is not the path of a napl binary')
  return bin
}

export async function runSmoke(args: SmokeArgs, io: SmokeIo): Promise<number> {
  if (!args.grants.includes(SMOKE_HOLD)) {
    io.out(`UNDECIDED: ${SMOKE_HOLD}\n`)
    return 2
  }
  const read = await readPrompts(args.prompts)
  if (read.errors.length > 0) {
    for (const error of read.errors) io.err(`${error}\n`)
    return 3
  }
  const naplBin = requireNaplBin()
  const variants = groupByVariant(read.prompts)
  const workRoot = await mkdtemp(join(tmpdir(), 's01-smoke-'))
  for (const [variantId, prompts] of variants) {
    await runVariant({
      runDir: args.runDir,
      runId: basename(args.runDir),
      pin: args.pin,
      variantId,
      prompts,
      workRoot: join(workRoot, variantId),
      overlayPackageDir: overlayPackageDir(),
      naplBin,
      capturesDir: args.captures,
      turnTimeoutMs: args.turnTimeoutMs,
      startEngine: liveEngines(),
    })
  }
  const checked = checkRunLogs(args.runDir)
  for (const error of checked.errors) io.err(`${error}\n`)
  return checked.ok ? 0 : 3
}
