import {readFileSync, readdirSync} from 'node:fs'
import {join} from 'node:path'
import {z} from 'zod'

const Quantiles = z.object({n: z.number(), p50: z.number().nullable(), p95: z.number().nullable()})
const Measured = z.object({n: z.number(), p50: z.number(), p95: z.number()})

const SiteSummarySchema = z.object({
  siteKey: z.string(),
  status: z.union([
    z.object({kind: z.literal('measured')}),
    z.object({kind: z.literal('UNDECIDED'), reason: z.string()}),
  ]),
  probes: z.object({total: z.number(), discriminating: z.number()}),
  configuredLoads: z.number(),
  notApplied: z.number(),
  reapplyNotApplied: z.number(),
  traceMissing: z.number(),
  extensionScriptMs: Measured,
  addedMainThreadMs: Measured,
  medianMainThreadMs: z.object({withExtension: z.number(), without: z.number()}),
  frames: z.object({loads: z.number(), applied: z.number(), medianFrameMs: z.number()}),
  storageReadMs: Quantiles,
  spaReapplyScriptMs: Quantiles,
  navigationFailures: z.array(z.string()),
})

const SummarySchema = z.object({
  label: z.string(),
  limits: z.object({coldLoads: z.number(), warmLoads: z.number()}),
  sites: z.array(SiteSummarySchema),
  predicates: z.array(z.object({id: z.string(), reasons: z.array(z.string())})),
})

const ResultSchema = z.object({
  exit: z.string(),
  notes: z.string(),
  limits: z.object({coldLoads: z.number(), warmLoads: z.number()}),
})

export function readRun(runsDir: string) {
  const [runId] = readdirSync(runsDir)
  const runDir = join(runsDir, runId ?? '')
  const read = (name: string): unknown => JSON.parse(readFileSync(join(runDir, name), 'utf8'))
  const summary = SummarySchema.parse(read('summary.json'))
  const [site] = summary.sites
  if (site === undefined) throw new Error('the summary has no Site')
  return {runDir, summary, site, result: ResultSchema.parse(read('result.json'))}
}
