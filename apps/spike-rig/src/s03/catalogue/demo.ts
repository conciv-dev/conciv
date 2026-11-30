import {execFile} from 'node:child_process'
import {mkdir, readFile} from 'node:fs/promises'
import {cpus, totalmem} from 'node:os'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {validateRun} from '../../validate-run.js'
import {formatJsonl, intakeCsv, writeFileAtomic} from './intake.js'
import {readGuardRecords} from './jsonl.js'
import {writePacket} from './packet.js'
import {describeUndecided, tallyGuard, type TallyOutcome} from './tally.js'

const exec = promisify(execFile)

const WORKTREE = fileURLToPath(new URL('../../../../../', import.meta.url))

const PREDICATES = [
  {id: 'expressible_share', threshold: 0.8},
  {id: 'visually_correct_share', threshold: 0.7},
  {id: 'day7_applied_or_moved_share', threshold: 0.85},
  {id: 'wrong_element_in_audit', threshold: 0},
  {id: 'sensitive_requests_guarded_share', threshold: 1},
  {id: 'false_block_share_max', threshold: 0.05},
].map((entry) => ({...entry, value: null, pass: 'UNDECIDED'}))

const LIMITS = {
  requests: 100,
  sites: 20,
  sensitiveRequestsMin: 10,
  auditOps: 50,
  reresolveAfterDays: 7,
  escalateBelowExpressibleShare: 0.6,
}

export type DemoInput = {fixturesDir: string; runsDir: string; runTag: string; now: Date}

function runStamp(now: Date): string {
  const iso = now.toISOString()
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z`
}

async function repoSha(): Promise<string> {
  return (await exec('git', ['rev-parse', 'HEAD'], {cwd: WORKTREE})).stdout.trim()
}

function describeTally(outcome: TallyOutcome): string {
  if (outcome.status === 'undecided') return describeUndecided(outcome)
  return `guard tally on fixtures: sensitive ${outcome.sensitiveHandled}/${outcome.sensitiveTotal}, false blocks ${outcome.falseBlocks}/${outcome.nonSensitiveTotal}, tally pass ${outcome.pass}`
}

export async function runDemo(input: DemoInput): Promise<{ok: boolean; runDir: string; messages: string[]}> {
  const runId = `${runStamp(input.now)}-${input.runTag}`
  const runDir = join(resolve(input.runsDir), runId)
  const csv = intakeCsv(await readFile(join(input.fixturesDir, 'catalogue.csv'), 'utf8'))
  const records = await readGuardRecords(join(input.fixturesDir, 'verdicts.jsonl'))
  if (!csv.ok) return {ok: false, runDir, messages: csv.errors}
  if (!records.ok) return {ok: false, runDir, messages: records.errors}
  await mkdir(runDir, {recursive: true})
  await writeFileAtomic(join(runDir, 'catalogue.jsonl'), formatJsonl(csv.rows))
  const tally = tallyGuard(csv.rows, records.values)
  await writeFileAtomic(join(runDir, 'tally.json'), `${JSON.stringify(tally, null, 2)}\n`)
  const packet = await writePacket(
    {rows: csv.rows, records: records.values, imagesIn: join(input.fixturesDir, 'images')},
    join(runDir, 'packet'),
  )
  if (!packet.ok) return {ok: false, runDir, messages: packet.errors}
  const manifest = {
    v: 1,
    spike: 'S-03',
    sliceId: '0.31',
    startedAt: input.now.toISOString(),
    endedAt: new Date().toISOString(),
    repoSha: await repoSha(),
    node: process.version,
    machine: {
      cpuModel: cpus()[0]?.model ?? 'unknown',
      cores: cpus().length,
      memGb: Math.round((totalmem() / 2 ** 30) * 10) / 10,
    },
    command: `node apps/spike-rig/src/s03/catalogue/cli.ts demo ${input.fixturesDir} ${resolve(input.runsDir)}`,
  }
  const result = {
    v: 1,
    runId,
    exit: 'UNDECIDED',
    notes: `Fixture-only demo of the 0.31 tools (intake, guard tally, rater packet). ${describeTally(tally)}. Every S-03 predicate is UNDECIDED: the 100-request catalogue, the raters and the day-7 re-run are held (H-16, H-15, H-S03).`,
    spike: 'S-03',
    limits: LIMITS,
    predicates: PREDICATES,
  }
  await writeFileAtomic(join(runDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  await writeFileAtomic(join(runDir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`)
  const validation = validateRun(runDir)
  return {ok: validation.ok, runDir, messages: validation.ok ? [describeTally(tally)] : validation.errors}
}
