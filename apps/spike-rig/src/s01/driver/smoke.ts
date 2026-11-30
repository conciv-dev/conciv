import {existsSync} from 'node:fs'
import {mkdtemp, readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {basename, dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {z} from 'zod'
import {checkRunLogs} from './check.js'
import {liveEngines} from './live-engine.js'
import {runVariant, type VariantPrompt} from './run-variant.js'

const SMOKE_HOLD = 'H-01'

export type SmokeIo = {out: (text: string) => void; err: (text: string) => void}

export type SmokeArgs = {runDir: string; pin: string; prompts: string; captures?: string; grants: string[]}

const PromptLineSchema = z.looseObject({
  promptId: z.string().min(1),
  variantId: z.string().min(1),
  turnIndex: z.number().int().min(1),
  siteKey: z.string().min(1),
  text: z.string().min(1),
})

type SmokePrompt = z.infer<typeof PromptLineSchema>

export function parseSmokeArgs(args: readonly string[]): SmokeArgs {
  const {values, positionals} = parseArgs({
    args: [...args],
    allowPositionals: true,
    strict: true,
    options: {
      pin: {type: 'string'},
      prompts: {type: 'string'},
      captures: {type: 'string'},
      grant: {type: 'string', multiple: true},
    },
  })
  const [runDir, ...extra] = positionals
  if (runDir === undefined || extra.length > 0) throw new Error('smoke takes exactly one <runDir>')
  if (values.pin === undefined || values.pin === '') throw new Error('smoke needs --pin <model>')
  if (values.prompts === undefined || values.prompts === '') throw new Error('smoke needs --prompts <smoke-v1.jsonl>')
  return {
    runDir: resolve(runDir),
    pin: values.pin,
    prompts: resolve(values.prompts),
    ...(values.captures === undefined ? {} : {captures: resolve(values.captures)}),
    grants: values.grant ?? [],
  }
}

async function readPrompts(path: string): Promise<SmokePrompt[]> {
  const rows = (await readFile(path, 'utf8')).split('\n').filter((row) => row.trim() !== '')
  return rows.map((row) => PromptLineSchema.parse(JSON.parse(row)))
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
  const naplBin = requireNaplBin()
  const variants = groupByVariant(await readPrompts(args.prompts))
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
      startEngine: liveEngines(),
    })
  }
  const checked = checkRunLogs(args.runDir)
  for (const error of checked.errors) io.err(`${error}\n`)
  return checked.ok ? 0 : 3
}
