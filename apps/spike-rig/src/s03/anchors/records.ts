import {z} from 'zod'
import {AnchorSchema} from '@internal/overlay'
import {AnchorStatusSchema, OpIdSchema, SiteKeySchema} from './ids.js'

export const UNDECIDED_DAY0_MISSING = 'UNDECIDED: day0-missing'

const FingerprintSchema = z.strictObject({
  tag: z.string().min(1),
  text: z.string().max(80),
  path: z.string().min(1),
})

export const ResolutionSchema = z
  .strictObject({status: AnchorStatusSchema, fingerprint: FingerprintSchema.nullable()})
  .refine((resolution) => (resolution.status === 'missing') === (resolution.fingerprint === null), {
    message: 'fingerprint is null exactly when status is missing',
  })

const VerdictSchema = z.enum(['applied', 'moved', 'missing', 'wrong-element', UNDECIDED_DAY0_MISSING])

const ReresolveRecordSchema = z.strictObject({
  opId: OpIdSchema,
  siteKey: SiteKeySchema,
  day0: ResolutionSchema,
  dayN: ResolutionSchema,
  verdict: VerdictSchema,
})

export const SiteOpsSchema = z
  .strictObject({
    siteKey: SiteKeySchema,
    ops: z.array(z.strictObject({opId: OpIdSchema, anchor: AnchorSchema, note: z.string().optional()})).min(1),
  })
  .refine((site) => new Set(site.ops.map((op) => op.opId)).size === site.ops.length, {message: 'duplicate opId'})

export type Fingerprint = z.infer<typeof FingerprintSchema>
export type Resolution = z.infer<typeof ResolutionSchema>
export type Verdict = z.infer<typeof VerdictSchema>
export type ReresolveRecord = z.infer<typeof ReresolveRecordSchema>
export type SiteOps = z.infer<typeof SiteOpsSchema>

export type Summary = {
  eligible: number
  undecided: number
  applied: number
  moved: number
  missing: number
  wrongElementCount: number
  appliedOrMovedShare: number | null
}

function agrees(day0: Fingerprint | null, dayN: Fingerprint | null): boolean {
  if (day0 === null || dayN === null) return false
  return (day0.tag === dayN.tag && day0.text === dayN.text) || day0.path === dayN.path
}

export function verdictFor(day0: Resolution, dayN: Resolution): Verdict {
  if (day0.status === 'missing') return UNDECIDED_DAY0_MISSING
  if (dayN.status === 'missing') return 'missing'
  return agrees(day0.fingerprint, dayN.fingerprint) ? dayN.status : 'wrong-element'
}

export function buildRecords(
  site: SiteOps,
  day0: readonly Resolution[],
  dayN: readonly Resolution[],
): ReresolveRecord[] {
  return site.ops.flatMap((op, index) => {
    const before = day0[index]
    const after = dayN[index]
    if (before === undefined || after === undefined) throw new Error(`no resolution for ${op.opId}`)
    return [{opId: op.opId, siteKey: site.siteKey, day0: before, dayN: after, verdict: verdictFor(before, after)}]
  })
}

export function summarise(records: readonly ReresolveRecord[]): Summary {
  const count = (verdict: Verdict): number => records.filter((record) => record.verdict === verdict).length
  const undecided = count(UNDECIDED_DAY0_MISSING)
  const eligible = records.length - undecided
  const applied = count('applied')
  const moved = count('moved')
  return {
    eligible,
    undecided,
    applied,
    moved,
    missing: count('missing'),
    wrongElementCount: count('wrong-element'),
    appliedOrMovedShare: eligible === 0 ? null : (applied + moved) / eligible,
  }
}

export function toJsonl(records: readonly ReresolveRecord[]): string {
  return records.map((record) => `${JSON.stringify(record)}\n`).join('')
}

export function parseJsonl(text: string): ReresolveRecord[] {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => ReresolveRecordSchema.parse(JSON.parse(line)))
}
