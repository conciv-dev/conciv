import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {z} from 'zod'
import {TURNS_PER_VARIANT} from './limits.js'

const LEDGER_FILE = 'exclusions.jsonl'

const INFRA_REASONS = ['harness-exit', 'harness-silent', 'provider-error', 'machine-fault', 'rig-defect'] as const

const LedgerLineSchema = z.strictObject({
  pin: z.string().min(1),
  variantId: z.string().min(1),
  turnIndex: z.number().int().min(1).max(TURNS_PER_VARIANT),
  reason: z.enum(INFRA_REASONS),
  error: z.string(),
  startedAt: z.iso.datetime({offset: true}),
  endedAt: z.iso.datetime({offset: true}),
})

export type LedgerLine = z.infer<typeof LedgerLineSchema>
export type LedgerRead = {ok: true; lines: LedgerLine[]} | {ok: false; errors: string[]}

export function attemptsFor(lines: readonly LedgerLine[], pin: string, variantId: string, turnIndex: number): number {
  return lines.filter((line) => line.pin === pin && line.variantId === variantId && line.turnIndex === turnIndex).length
}

function parseRow(row: string, where: string): {line?: LedgerLine; error?: string} {
  try {
    const value: unknown = JSON.parse(row)
    const parsed = LedgerLineSchema.safeParse(value)
    if (parsed.success) return {line: parsed.data}
    return {
      error: `${where}: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`,
    }
  } catch {
    return {error: `${where}: not JSON`}
  }
}

export function readLedger(runDir: string): LedgerRead {
  const path = join(runDir, LEDGER_FILE)
  if (!existsSync(path)) return {ok: true, lines: []}
  const parsed = readFileSync(path, 'utf8')
    .split('\n')
    .map((row, index) => ({row, where: `${LEDGER_FILE}:${index + 1}`}))
    .filter(({row}) => row.trim() !== '')
    .map(({row, where}) => parseRow(row, where))
  const errors = parsed.flatMap((entry) => (entry.error === undefined ? [] : [entry.error]))
  if (errors.length > 0) return {ok: false, errors}
  return {ok: true, lines: parsed.flatMap((entry) => (entry.line === undefined ? [] : [entry.line]))}
}
