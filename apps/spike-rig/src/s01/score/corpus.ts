import {createHash} from 'node:crypto'
import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {z} from 'zod'

const PROMPTS_FILE = 'prompts-v1.jsonl'
const SMOKE_FILE = 'smoke-v1.jsonl'
const LOCK_FILE = 'LOCK.json'
const VOIDED_FILE = 'voided.json'

const PromptSchema = z.looseObject({
  promptId: z.string().min(1),
  variantId: z.string().min(1),
  turnIndex: z.number().int(),
  siteKey: z.string().min(1),
  text: z.string().min(1),
  revises: z.string().optional(),
  extends: z.string().optional(),
  pick: z
    .looseObject({css: z.string().optional(), role: z.string().optional(), text: z.string().optional()})
    .optional(),
})

const LockSchema = z.looseObject({
  lockedAt: z.iso.datetime({offset: true}),
  corpusSha256: z.string().regex(/^[0-9a-f]{64}$/),
})
const VoidedSchema = z.looseObject({voided: z.array(z.looseObject({promptId: z.string().min(1)}))})

export type Prompt = z.infer<typeof PromptSchema>

export type Corpus = {
  prompts: Prompt[]
  smoke: Prompt[]
  lockedAt: string
  lockHashMatches: boolean
  voidedIds: string[]
}

export type CorpusRead = {ok: true; corpus: Corpus} | {ok: false; errors: string[]}

export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

export function normaliseText(text: string): string {
  return text.toLowerCase().replaceAll(/\s+/g, ' ').trim()
}

function readJson(path: string): {ok: true; value: unknown} | {ok: false; error: string} {
  if (!existsSync(path)) return {ok: false, error: `${path} is missing`}
  try {
    return {ok: true, value: JSON.parse(readFileSync(path, 'utf8'))}
  } catch {
    return {ok: false, error: `${path} is not JSON`}
  }
}

function readPrompts(path: string): {prompts: Prompt[]; errors: string[]} {
  if (!existsSync(path)) return {prompts: [], errors: [`${path} is missing`]}
  const rows = readFileSync(path, 'utf8')
    .split('\n')
    .filter((row) => row.trim() !== '')
    .map((row, index) => {
      try {
        const parsed = PromptSchema.safeParse(JSON.parse(row))
        return parsed.success ? {prompt: parsed.data} : {error: `${path}:${index + 1} does not match the prompt record`}
      } catch {
        return {error: `${path}:${index + 1} is not JSON`}
      }
    })
  return {
    prompts: rows.flatMap((row) => (row.prompt === undefined ? [] : [row.prompt])),
    errors: rows.flatMap((row) => (row.error === undefined ? [] : [row.error])),
  }
}

function readVoided(dir: string): {ids: string[]; errors: string[]} {
  if (!existsSync(join(dir, VOIDED_FILE))) return {ids: [], errors: []}
  const file = readJson(join(dir, VOIDED_FILE))
  if (!file.ok) return {ids: [], errors: [file.error]}
  const parsed = VoidedSchema.safeParse(file.value)
  if (!parsed.success) return {ids: [], errors: [`${VOIDED_FILE} does not match its format`]}
  return {ids: parsed.data.voided.map((entry) => entry.promptId), errors: []}
}

export function readCorpus(dir: string): CorpusRead {
  const prompts = readPrompts(join(dir, PROMPTS_FILE))
  const smoke = readPrompts(join(dir, SMOKE_FILE))
  const lockFile = readJson(join(dir, LOCK_FILE))
  const lock = lockFile.ok ? LockSchema.safeParse(lockFile.value) : undefined
  const voided = readVoided(dir)
  const errors = [
    ...prompts.errors,
    ...smoke.errors,
    ...(lockFile.ok ? [] : [lockFile.error]),
    ...(lock !== undefined && !lock.success ? [`${LOCK_FILE} does not match its format`] : []),
    ...voided.errors,
  ]
  if (errors.length > 0 || lock === undefined || !lock.success) return {ok: false, errors}
  const bytes = readFileSync(join(dir, PROMPTS_FILE))
  return {
    ok: true,
    corpus: {
      prompts: prompts.prompts,
      smoke: smoke.prompts,
      lockedAt: lock.data.lockedAt,
      lockHashMatches: sha256(bytes) === lock.data.corpusSha256,
      voidedIds: voided.ids,
    },
  }
}

export function voidedClosure(corpus: Corpus): Set<string> {
  const voided = new Set(corpus.voidedIds)
  let grew = true
  while (grew) {
    const before = voided.size
    for (const prompt of corpus.prompts) {
      const links = [prompt.revises, prompt.extends]
      if (links.some((link) => link !== undefined && voided.has(link))) voided.add(prompt.promptId)
    }
    grew = voided.size > before
  }
  return voided
}
