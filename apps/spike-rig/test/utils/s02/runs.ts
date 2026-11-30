import {readFileSync, readdirSync} from 'node:fs'
import {join} from 'node:path'
import {z} from 'zod'

const Quantiles = z.object({n: z.number(), p50: z.number().nullable(), p95: z.number().nullable()})

const SiteSummarySchema = z.object({
  siteKey: z.string(),
  status: z.union([
    z.object({kind: z.literal('measured')}),
    z.object({kind: z.literal('UNDECIDED'), reason: z.string()}),
  ]),
  probes: z.object({total: z.number(), discriminating: z.number()}),
  notApplied: z.number(),
  traceMissing: z.number(),
  extensionScriptMs: Quantiles,
  addedMainThreadMs: Quantiles,
  medianMainThreadMs: z.object({withExtension: z.number().nullable(), without: z.number().nullable()}),
  frames: z.object({loads: z.number(), applied: z.number(), medianFrameMs: z.number().nullable()}),
  storageReadMs: Quantiles,
  spaReapplyScriptMs: Quantiles,
  navigationFailures: z.array(z.string()),
})

const SummarySchema = z.object({
  label: z.string(),
  sites: z.array(SiteSummarySchema),
  predicates: z.array(z.object({id: z.string(), reasons: z.array(z.string())})),
})

const ResultSchema = z.object({exit: z.string(), notes: z.string()})

export function readRun(runsDir: string) {
  const [runId] = readdirSync(runsDir)
  const runDir = join(runsDir, runId ?? '')
  const read = (name: string): unknown => JSON.parse(readFileSync(join(runDir, name), 'utf8'))
  return {runDir, summary: SummarySchema.parse(read('summary.json')), result: ResultSchema.parse(read('result.json'))}
}
