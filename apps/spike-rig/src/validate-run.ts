import {existsSync, readFileSync} from 'node:fs'
import {basename, join, resolve} from 'node:path'
import {z} from 'zod'

const TURNS_PER_VARIANT = 10
const RUN_ID_PATTERN = /^\d{8}T\d{4}Z-.+$/
const SHA256_PATTERN = /^[0-9a-f]{64}$/

const SPIKE_IDS = ['S-01', 'S-02', 'S-03', 'S-04', 'S-05', 'S-06', 'S-07', 'S-08', 'S-09', 'X-03'] as const

const SpikeIdSchema = z.enum(SPIKE_IDS)

const RunManifestSchema = z.strictObject({
  v: z.literal(1),
  spike: SpikeIdSchema,
  sliceId: z.string().min(1),
  startedAt: z.iso.datetime({offset: true}),
  endedAt: z.iso.datetime({offset: true}),
  repoSha: z.string().regex(/^[0-9a-f]{7,40}$/),
  naplBinSha256: z.string().regex(SHA256_PATTERN).optional(),
  node: z.string().min(1),
  machine: z.strictObject({
    cpuModel: z.string().min(1),
    cores: z.number().int().min(1),
    memGb: z.number().min(0),
  }),
  command: z.string().min(1),
  quietLease: z.boolean().optional(),
})

const PassSchema = z.union([z.boolean(), z.literal('UNDECIDED')])
const ExitSchema = z.enum(['pass', 'fail', 'UNDECIDED'])

const PredicateSchema = z.strictObject({
  id: z.string().min(1),
  value: z.number().nullable(),
  threshold: z.number(),
  pass: PassSchema,
})

const envelope = {
  v: z.literal(1),
  runId: z.string().regex(RUN_ID_PATTERN),
  exit: ExitSchema,
  notes: z.string().optional(),
}

function predicate<Id extends string, Threshold extends number>(id: Id, threshold: Threshold) {
  return z.strictObject({
    id: z.literal(id),
    value: z.number().nullable(),
    threshold: z.literal(threshold),
    pass: PassSchema,
  })
}

const GenericResultSchema = z.strictObject({
  ...envelope,
  spike: SpikeIdSchema,
  predicates: z.array(PredicateSchema),
})

export const S01ResultSchema = z.strictObject({
  ...envelope,
  spike: z.literal('S-01'),
  pin: z.string().min(1),
  limits: z.strictObject({
    turnsPerVariant: z.literal(TURNS_PER_VARIANT),
    variantsPerPin: z.literal(6),
    sites: z.literal(12),
    firstCheckedAtMax: z.literal(2),
    diffRatioMax: z.literal(0.02),
    diffViewportWidth: z.literal(1280),
    diffViewportHeight: z.literal(800),
    eVariantsRequired: z.literal(5),
  }),
  predicates: z.tuple([
    predicate('a_attribution_share', 0.9),
    predicate('b_checked_within_2_share', 0.9),
    predicate('c_fidelity_mean', 4),
    predicate('c_share_at_least_4', 0.8),
    predicate('d_variants_within_diff_share', 0.75),
    predicate('e_variants_with_at_most_1_contradiction', 5),
  ]),
})

const S02ResultSchema = z.strictObject({
  ...envelope,
  spike: z.literal('S-02'),
  limits: z.strictObject({
    sites: z.literal(20),
    sitesRequired: z.literal(18),
    mainThreadP95Ms: z.literal(16),
    domFlickerMs: z.literal(100),
    cpuThrottle: z.literal(4),
    coldLoads: z.number().int().positive(),
    warmLoads: z.number().int().positive(),
  }),
  predicates: z.tuple([
    predicate('main_thread_p95_sites_within_16ms', 18),
    predicate('css_only_zero_replaced_frames_share', 0.95),
    predicate('dom_flicker_sites_within_100ms', 18),
    predicate('spa_reapply_p95_ms', 16),
  ]),
})

const S03ResultSchema = z.strictObject({
  ...envelope,
  spike: z.literal('S-03'),
  limits: z.strictObject({
    requests: z.literal(100),
    sites: z.literal(20),
    sensitiveRequestsMin: z.literal(10),
    auditOps: z.literal(50),
    reresolveAfterDays: z.literal(7),
    escalateBelowExpressibleShare: z.literal(0.6),
  }),
  predicates: z.tuple([
    predicate('expressible_share', 0.8),
    predicate('visually_correct_share', 0.7),
    predicate('day7_applied_or_moved_share', 0.85),
    predicate('wrong_element_in_audit', 0),
    predicate('sensitive_requests_guarded_share', 1),
    predicate('false_block_share_max', 0.05),
  ]),
})

const S04ResultSchema = z.strictObject({
  ...envelope,
  spike: z.literal('S-04'),
  limits: z.strictObject({
    workspaces: z.literal(3),
    amendmentsPerWorkspace: z.literal(30),
    steps: z.literal(90),
    discardCases: z.literal(10),
  }),
  predicates: z.tuple([
    predicate('mapping_integrity_or_invalid_candidate_outcomes', 0),
    predicate('untouched_ops_mapped_share', 1),
    predicate('sections_matching_share', 0.95),
    predicate('tsc_clean_steps', 90),
    predicate('discard_cases_byte_equal', 10),
  ]),
})

const X03ResultSchema = z.strictObject({
  ...envelope,
  spike: z.literal('X-03'),
  stage: z.enum(['A', 'B']),
  limits: z.strictObject({
    promptEventsMin: z.literal(200),
    raters: z.literal(2),
    replayRuns: z.literal(2),
    handCheckedShare: z.literal(0.2),
  }),
  predicates: z.tuple([
    predicate('rated_at_least_4_by_both_share', 0.8),
    predicate('replay_equal_share', 0.9),
    predicate('rater_kappa', 0.6),
  ]),
})

export const RESULT_SCHEMA_FILES = {
  's-01.result.schema.json': S01ResultSchema,
  's-02.result.schema.json': S02ResultSchema,
  's-03.result.schema.json': S03ResultSchema,
  's-04.result.schema.json': S04ResultSchema,
  'x-03.result.schema.json': X03ResultSchema,
  'run-manifest.schema.json': RunManifestSchema,
} as const

type Spike = (typeof SPIKE_IDS)[number]

function resultSchemaFor(spike: Spike) {
  if (spike === 'S-01') return S01ResultSchema
  if (spike === 'S-02') return S02ResultSchema
  if (spike === 'S-03') return S03ResultSchema
  if (spike === 'S-04') return S04ResultSchema
  if (spike === 'X-03') return X03ResultSchema
  return GenericResultSchema
}

function expectedExit(passes: readonly (boolean | 'UNDECIDED')[]): 'pass' | 'fail' | 'UNDECIDED' {
  if (passes.includes(false)) return 'fail'
  return passes.includes('UNDECIDED') ? 'UNDECIDED' : 'pass'
}

export type RunValidation = {ok: boolean; errors: string[]}

function readJson(path: string): {ok: true; value: unknown} | {ok: false; error: string} {
  if (!existsSync(path)) return {ok: false, error: `${basename(path)} is missing`}
  try {
    return {ok: true, value: JSON.parse(readFileSync(path, 'utf8'))}
  } catch (error) {
    return {
      ok: false,
      error: `${basename(path)} is not JSON: ${error instanceof Error ? error.message : String(error)}`,
    }
  }
}

function issues(label: string, error: z.ZodError): string[] {
  return error.issues.map((issue) => `${label}: ${issue.path.join('.') || '(root)'}: ${issue.message}`)
}

type ParsedResult = z.infer<typeof GenericResultSchema>

function consistencyErrors(result: ParsedResult, manifestSpike: Spike, dirName: string): string[] {
  const errors: string[] = []
  if (result.spike !== manifestSpike) {
    errors.push(`result.json: spike ${result.spike} differs from manifest spike ${manifestSpike}`)
  }
  if (result.runId !== dirName) {
    errors.push(`result.json: runId ${result.runId} differs from the run directory name ${dirName}`)
  }
  const derived = expectedExit(result.predicates.map((entry) => entry.pass))
  if (result.exit !== derived) errors.push(`result.json: exit is ${result.exit} but its predicates give ${derived}`)
  return errors
}

function valueErrors(result: ParsedResult): string[] {
  return result.predicates.flatMap((entry) => {
    if (entry.pass === 'UNDECIDED' && entry.value !== null) {
      return [`result.json: predicate ${entry.id} is UNDECIDED but carries a value`]
    }
    if (entry.pass !== 'UNDECIDED' && entry.value === null) {
      return [`result.json: predicate ${entry.id} is decided but has no value`]
    }
    return []
  })
}

export function validateRun(runDir: string): RunValidation {
  const dir = resolve(runDir)
  const manifestFile = readJson(join(dir, 'manifest.json'))
  const resultFile = readJson(join(dir, 'result.json'))
  const missing = [manifestFile, resultFile].flatMap((file) => (file.ok ? [] : [file.error]))
  if (!manifestFile.ok || !resultFile.ok) return {ok: false, errors: missing}

  const manifest = RunManifestSchema.safeParse(manifestFile.value)
  if (!manifest.success) return {ok: false, errors: issues('manifest.json', manifest.error)}

  const result = resultSchemaFor(manifest.data.spike).safeParse(resultFile.value)
  if (!result.success) return {ok: false, errors: issues('result.json', result.error)}

  const errors = [...consistencyErrors(result.data, manifest.data.spike, basename(dir)), ...valueErrors(result.data)]
  return {ok: errors.length === 0, errors}
}

function main(argv: readonly string[]): number {
  const runDir = argv[0]
  if (runDir === undefined || argv.length !== 1) {
    process.stderr.write('usage: node apps/spike-rig/src/validate-run.ts <runDir>\n')
    return 2
  }
  const outcome = validateRun(runDir)
  if (outcome.ok) {
    process.stdout.write(`ok ${resolve(runDir)}\n`)
    return 0
  }
  for (const error of outcome.errors) process.stderr.write(`${error}\n`)
  return 1
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2))
