import {existsSync, readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {z} from 'zod'

const DEFAULT_VARIANTS = fileURLToPath(new URL('../spikes/S-01/protocol/variants-v1.json', import.meta.url))
const DIFF_LIMIT = 0.02
const NOISE_LIMIT = 0.002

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

const MeasurementsSchema = z.strictObject({v: z.literal(1), records: z.array(MeasurementSchema)})

const VariantsSchema = z.strictObject({
  v: z.literal(1),
  variants: z.array(
    z.strictObject({variantId: z.string().min(1), sites: z.tuple([z.string().min(1), z.string().min(1)])}),
  ),
})

type Measurement = z.infer<typeof MeasurementSchema>
type Variant = z.infer<typeof VariantsSchema>['variants'][number]
type Verdict = 'PASS' | 'FAIL' | 'UNDECIDED'
type SiteStatus = 'pass' | 'fail' | 'missing' | 'noise' | 'vacuous'
type Judgement = {verdict: Verdict; reasons: string[]}
type VariantResult = Judgement & {variantId: string; sites: string}
type PinResult = Judgement & {pin: string; variants: VariantResult[]; detail: string}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

function nullScore(record: Measurement): number {
  return Math.min(record.originalVsUnmodified, record.emptyVsOriginal)
}

function measuredStatus(record: Measurement, regenerated: number): SiteStatus {
  if (record.noiseFloor > NOISE_LIMIT) return 'noise'
  if (regenerated > DIFF_LIMIT) return 'fail'
  return nullScore(record) <= DIFF_LIMIT ? 'vacuous' : 'pass'
}

function siteStatus(record: Measurement | undefined): SiteStatus {
  if (record === undefined || record.regeneratedVsOriginal === null) return 'missing'
  return measuredStatus(record, record.regeneratedVsOriginal)
}

function judgeVariant(statuses: readonly SiteStatus[]): Judgement {
  if (statuses.includes('fail')) return {verdict: 'FAIL', reasons: []}
  const open = [...new Set(statuses.filter((status) => status !== 'pass'))].toSorted()
  return open.length === 0 ? {verdict: 'PASS', reasons: []} : {verdict: 'UNDECIDED', reasons: open}
}

function variantResult(variant: Variant, records: readonly Measurement[]): VariantResult {
  const statuses = variant.sites.map((siteKey) => siteStatus(records.find((record) => record.siteKey === siteKey)))
  const sites = variant.sites.map((siteKey, index) => `${siteKey}=${statuses[index]}`).join(' ')
  return {variantId: variant.variantId, sites, ...judgeVariant(statuses)}
}

function pinJudgement(results: readonly VariantResult[], held: readonly string[]): Judgement {
  if (held.length > 0) return {verdict: 'UNDECIDED', reasons: ['variant held']}
  const required = Math.ceil((results.length * 3) / 4)
  const passes = results.filter((result) => result.verdict === 'PASS').length
  const open = results.filter((result) => result.verdict === 'UNDECIDED')
  if (passes >= required) return {verdict: 'PASS', reasons: []}
  if (passes + open.length < required) return {verdict: 'FAIL', reasons: []}
  return {verdict: 'UNDECIDED', reasons: [...new Set(open.flatMap((result) => result.reasons))].toSorted()}
}

function pinResult(pin: string, variants: readonly Variant[], records: readonly Measurement[]): PinResult {
  const mine = records.filter((record) => record.pin === pin)
  const results = variants.map((variant) =>
    variantResult(
      variant,
      mine.filter((record) => record.variantId === variant.variantId),
    ),
  )
  const held = variants.filter((variant) => !mine.some((record) => record.variantId === variant.variantId))
  const passes = results.filter((result) => result.verdict === 'PASS').length
  const fails = results.filter((result) => result.verdict === 'FAIL').length
  const detail = `${passes} pass, ${fails} fail, ${results.length - passes - fails} undecided of ${results.length}`
  return {
    pin,
    variants: results,
    detail,
    ...pinJudgement(
      results,
      held.map((variant) => variant.variantId),
    ),
  }
}

function structuralProblems(records: readonly Measurement[], variants: readonly Variant[]): string[] {
  const seen = new Set<string>()
  return records.flatMap((record) => {
    const key = `${record.pin}/${record.variantId}/${record.siteKey}`
    const variant = variants.find((candidate) => candidate.variantId === record.variantId)
    const repeated = seen.has(key)
    seen.add(key)
    return [
      ...(variant?.sites.includes(record.siteKey) ? [] : [`${key} is not a Site of a Variant in the pairing`]),
      ...(repeated ? [`${key} is recorded twice`] : []),
    ]
  })
}

function label(judgement: Judgement): string {
  return judgement.reasons.length === 0 ? judgement.verdict : `${judgement.verdict}: ${judgement.reasons.join(', ')}`
}

function render(pins: readonly PinResult[]): string {
  return pins
    .flatMap((pin) => [
      ...pin.variants.map((result) => `${pin.pin} ${result.variantId} ${label(result)} (${result.sites})`),
      `${pin.pin} (d) ${label(pin)} (${pin.detail})`,
    ])
    .join('\n')
}

function overall(pins: readonly PinResult[]): Verdict {
  if (pins.some((pin) => pin.verdict === 'FAIL')) return 'FAIL'
  return pins.length > 0 && pins.every((pin) => pin.verdict === 'PASS') ? 'PASS' : 'UNDECIDED'
}

function exitCodeFor(verdict: Verdict): number {
  if (verdict === 'PASS') return 0
  return verdict === 'FAIL' ? 1 : 2
}

type Outcome = {text: string; code: number}

function judgeRecords(records: readonly Measurement[], variants: readonly Variant[]): Outcome {
  const problems = structuralProblems(records, variants)
  if (problems.length > 0) return {text: `FAIL ${problems.slice(0, 6).join('; ')}`, code: 1}
  const pins = [...new Set(records.map((record) => record.pin))].map((pin) => pinResult(pin, variants, records))
  const verdict = overall(pins)
  return {text: [render(pins), `verdict: ${verdict}`].join('\n'), code: exitCodeFor(verdict)}
}

function evaluate(source: string, variantsPath: string): Outcome {
  const variants = VariantsSchema.safeParse(readJson(variantsPath))
  if (!variants.success) return {text: 'FAIL the variants file does not match its format', code: 1}
  if (!existsSync(source)) {
    return {text: 'UNDECIDED: rebase records (no measurements file, the Rebase scoring has not run)', code: 2}
  }
  const measurements = MeasurementsSchema.safeParse(readJson(source))
  if (!measurements.success) return {text: 'FAIL the measurements file does not match its format', code: 1}
  return judgeRecords(measurements.data.records, variants.data.variants)
}

function main(args: readonly string[]): number {
  const {values, positionals} = parseArgs({
    args: [...args],
    options: {variants: {type: 'string'}},
    allowPositionals: true,
  })
  const outcome = evaluate(positionals[0] ?? '', values.variants ?? DEFAULT_VARIANTS)
  console.log(outcome.text)
  return outcome.code
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2))
