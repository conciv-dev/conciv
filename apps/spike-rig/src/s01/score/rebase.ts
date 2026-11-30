import {z} from 'zod'
import {meetsShare} from './bounds.js'
import {D_SHARE, DIFF_RATIO_MAX, NOISE_RATIO_MAX} from './limits.js'
import type {Variant} from './variants.js'

const Ratio = z.number().min(0).max(1)

const MeasurementSchema = z.strictObject({
  pin: z.string().min(1),
  variantId: z.string().min(1),
  siteKey: z.string().min(1),
  noiseFloor: Ratio,
  originalVsUnmodified: Ratio,
  emptyVsOriginal: Ratio,
  regeneratedVsOriginal: Ratio.nullable(),
})

export const MeasurementsSchema = z.strictObject({v: z.literal(1), records: z.array(MeasurementSchema)})

export type Measurement = z.infer<typeof MeasurementSchema>
export type SiteStatus = 'pass' | 'fail' | 'missing' | 'noise' | 'vacuous'
export type DVerdict = 'pass' | 'fail' | 'UNDECIDED'
export type Judgement = {verdict: DVerdict; reasons: string[]}
export type VariantJudgement = Judgement & {variantId: string; sites: Record<string, SiteStatus>}
export type PinDJudgement = Judgement & {variants: VariantJudgement[]; passes: number; total: number}

export function siteStatus(record: Measurement | undefined): SiteStatus {
  if (record === undefined || record.regeneratedVsOriginal === null) return 'missing'
  if (record.noiseFloor > NOISE_RATIO_MAX) return 'noise'
  if (record.regeneratedVsOriginal > DIFF_RATIO_MAX) return 'fail'
  return Math.min(record.originalVsUnmodified, record.emptyVsOriginal) <= DIFF_RATIO_MAX ? 'vacuous' : 'pass'
}

function judgeVariant(variant: Variant, records: readonly Measurement[]): VariantJudgement {
  const sites = Object.fromEntries(
    variant.sites.map((siteKey) => [siteKey, siteStatus(records.find((record) => record.siteKey === siteKey))]),
  )
  const statuses = Object.values(sites)
  if (statuses.includes('fail')) return {variantId: variant.variantId, sites, verdict: 'fail', reasons: []}
  const open = [...new Set(statuses.filter((status) => status !== 'pass'))].toSorted()
  return {variantId: variant.variantId, sites, verdict: open.length === 0 ? 'pass' : 'UNDECIDED', reasons: open}
}

export function judgePinD(variants: readonly Variant[], records: readonly Measurement[]): PinDJudgement {
  const mine = variants.map((variant) =>
    judgeVariant(
      variant,
      records.filter((record) => record.variantId === variant.variantId),
    ),
  )
  const held = variants.filter((variant) => !records.some((record) => record.variantId === variant.variantId))
  const passes = mine.filter((entry) => entry.verdict === 'pass').length
  const open = mine.filter((entry) => entry.verdict === 'UNDECIDED')
  const meets = meetsShare(mine.length, D_SHARE)
  const base = {variants: mine, passes, total: mine.length}
  if (held.length > 0) return {...base, verdict: 'UNDECIDED', reasons: ['variant held']}
  if (meets(passes)) return {...base, verdict: 'pass', reasons: []}
  if (!meets(passes + open.length)) return {...base, verdict: 'fail', reasons: []}
  return {...base, verdict: 'UNDECIDED', reasons: [...new Set(open.flatMap((entry) => entry.reasons))].toSorted()}
}
