import {execFile} from 'node:child_process'
import {mkdir, readdir, writeFile} from 'node:fs/promises'
import {cpus, totalmem} from 'node:os'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {validateRun} from '../../validate-run.js'
import {buildAuditSheet, type AuditOutcome} from './audit.js'
import {SiteKeySchema} from './ids.js'
import {snapshotPage, withContext} from './loader.js'
import {reresolveSite, readSiteOps} from './reresolve.js'
import {summarise, toJsonl, type ReresolveRecord, type Summary} from './records.js'

const exec = promisify(execFile)

const WORKTREE = fileURLToPath(new URL('../../../../../', import.meta.url))
const PREDICATES = [
  ['expressible_share', 0.8],
  ['visually_correct_share', 0.7],
  ['day7_applied_or_moved_share', 0.85],
  ['wrong_element_in_audit', 0],
  ['sensitive_requests_guarded_share', 1],
  ['false_block_share_max', 0.05],
]
const LIMITS = {
  requests: 100,
  sites: 20,
  sensitiveRequestsMin: 10,
  auditOps: 50,
  reresolveAfterDays: 7,
  escalateBelowExpressibleShare: 0.6,
}

function stamp(now: Date): string {
  const iso = now.toISOString()
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z`
}

async function repoSha(): Promise<string> {
  const out = await exec('git', ['rev-parse', 'HEAD'], {cwd: WORKTREE})
  return out.stdout.trim()
}

async function siteDirs(fixtures: string): Promise<string[]> {
  const entries = await readdir(fixtures, {withFileTypes: true})
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted()
    .map((name) => SiteKeySchema.parse(name))
}

async function collectRecords(fixtures: string, runDir: string, runtimeFile: string): Promise<ReresolveRecord[]> {
  const sites = await siteDirs(fixtures)
  return withContext(async (context) => {
    const records: ReresolveRecord[] = []
    for (const key of sites) {
      const dir = join(fixtures, key)
      const stored = join(runDir, 'snapshots', `${key}.mhtml`)
      await snapshotPage(context, join(dir, 'day0.html'), stored)
      const site = await readSiteOps(join(dir, 'ops.json'))
      records.push(
        ...(await reresolveSite(context, {
          site,
          day0Target: stored,
          dayNTarget: join(dir, 'dayN.html'),
          runtimeFile,
        })),
      )
    }
    return records
  })
}

function notesFor(summary: Summary, audit: AuditOutcome): string {
  const auditNote =
    audit.kind === 'sheet' ? `${audit.rows} rows, ${audit.wrongElementRows} wrong-element` : audit.reason
  return [
    'Fixture-only demo of the S-03 anchor tools over synthetic pages (D19: no real Site snapshots).',
    `Tool outputs, not S-03 measurements: appliedOrMovedShare ${summary.appliedOrMovedShare}, wrongElementCount ${summary.wrongElementCount},`,
    `eligible ${summary.eligible}, day0-missing ${summary.undecided}; audit sheet ${auditNote}.`,
    'Every S-03 predicate is UNDECIDED: the day-7 re-resolve, the manual audit, requests, raters and the guard tally are held.',
  ].join(' ')
}

function resultFor(runId: string, notes: string) {
  return {
    v: 1,
    runId,
    exit: 'UNDECIDED',
    notes,
    spike: 'S-03',
    limits: LIMITS,
    predicates: PREDICATES.map(([id, threshold]) => ({id, value: null, threshold, pass: 'UNDECIDED'})),
  }
}

async function writeManifest(runDir: string, runsDir: string, fixtures: string, window: [Date, Date]): Promise<void> {
  const manifest = {
    v: 1,
    spike: 'S-03',
    sliceId: '0.56',
    startedAt: window[0].toISOString(),
    endedAt: window[1].toISOString(),
    repoSha: await repoSha(),
    node: process.version,
    machine: {
      cpuModel: cpus()[0]?.model ?? 'unknown',
      cores: cpus().length,
      memGb: Math.round((totalmem() / 2 ** 30) * 10) / 10,
    },
    command: `node apps/spike-rig/src/s03/anchors/cli.ts demo --fixtures ${resolve(fixtures)} --runs-dir ${resolve(runsDir)}`,
  }
  await writeFile(join(runDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
}

export type DemoOptions = {fixtures: string; runsDir: string; runTag: string; seed: number; runtimeFile: string}

export async function runDemo(options: DemoOptions): Promise<number> {
  const startedAt = new Date()
  const runId = `${stamp(startedAt)}-${options.runTag}`
  const runDir = join(resolve(options.runsDir), runId)
  await mkdir(runDir, {recursive: true})
  const records = await collectRecords(resolve(options.fixtures), runDir, options.runtimeFile)
  const summary = summarise(records)
  const audit = buildAuditSheet(records, options.seed)
  await writeFile(join(runDir, 'records.jsonl'), toJsonl(records))
  await writeFile(join(runDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`)
  if (audit.kind === 'sheet') await writeFile(join(runDir, 'audit-sheet.csv'), audit.csv)
  await writeManifest(runDir, options.runsDir, options.fixtures, [startedAt, new Date()])
  await writeFile(
    join(runDir, 'result.json'),
    `${JSON.stringify(resultFor(runId, notesFor(summary, audit)), null, 2)}\n`,
  )
  const validation = validateRun(runDir)
  process.stdout.write(
    `${runDir}\n${JSON.stringify(summary)}\naudit ${audit.kind === 'sheet' ? `${audit.rows} rows` : audit.reason}\nvalidate-run ${validation.ok ? 'ok' : validation.errors.join(' | ')}\n`,
  )
  return validation.ok ? 0 : 1
}
