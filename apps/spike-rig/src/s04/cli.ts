import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {appendFile, mkdir, readFile, writeFile} from 'node:fs/promises'
import {cpus, totalmem} from 'node:os'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {validateRun} from '../validate-run.js'
import {AMENDMENTS_PER_WORKSPACE, DISCARD_CASES, WORKSPACES} from './model.js'
import {runWorkspace, type WorkspacePlan} from './runner.js'
import {decideExit, scoreRun, summarise, type PredicateResult} from './score.js'
import type {DiscardRecord, StepRecord} from './records.js'

const exec = promisify(execFile)

const SEEDS = [11, 23, 37]
const DISCARD_AFTER = [
  [5, 12, 20, 28],
  [8, 18, 27],
  [6, 15, 24],
]

const OVERLAY_PACKAGE_DIR = fileURLToPath(new URL('../../../../packages/overlay', import.meta.url))
const GRAB_CAPTURE_SOURCE = fileURLToPath(new URL('../../../../packages/grab/src/capture/capture.ts', import.meta.url))
const TSC_BIN = fileURLToPath(new URL('../../node_modules/typescript/bin/tsc', import.meta.url))
const WORKTREE = fileURLToPath(new URL('../../../../', import.meta.url))

function stamp(now: Date): string {
  const iso = now.toISOString()
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z`
}

function requireBin(env: NodeJS.ProcessEnv): string {
  const bin = env.NAPL_BIN ?? ''
  if (!existsSync(bin))
    throw new Error(`NAPL_BIN missing: set it to the absolute path of a built napl binary (got ${bin})`)
  return bin
}

async function sha256(file: string): Promise<string> {
  return createHash('sha256')
    .update(await readFile(file))
    .digest('hex')
}

async function repoSha(): Promise<string> {
  const out = await exec('git', ['rev-parse', 'HEAD'], {cwd: WORKTREE})
  return out.stdout.trim()
}

async function planFor(index: number, bin: string, runDir: string): Promise<WorkspacePlan> {
  const workspace = index + 1
  const root = join(runDir, 'workspaces')
  const tscProject = join(runDir, 'tsc', `ws${workspace}.json`)
  await mkdir(join(runDir, 'tsc'), {recursive: true})
  await writeFile(
    tscProject,
    JSON.stringify({
      extends: join(root, `s04-ws${workspace}`, 'tsconfig.json'),
      compilerOptions: {paths: {'@conciv/grab/capture': [GRAB_CAPTURE_SOURCE]}},
    }),
  )
  return {
    workspace,
    seed: SEEDS[index] ?? 1,
    bin,
    root,
    overlayPackageDir: OVERLAY_PACKAGE_DIR,
    tscBin: TSC_BIN,
    tscProject,
    amendments: AMENDMENTS_PER_WORKSPACE,
    discardAfter: DISCARD_AFTER[index] ?? [],
  }
}

function notesFor(steps: readonly StepRecord[], discards: readonly DiscardRecord[]): string {
  const s = summarise(steps, discards)
  return [
    `steps ${s.steps}, discards ${s.discards}.`,
    `affirmation requests answered as expected: ${s.affirmationRequests}; probe mismatches: ${s.probeMismatches}.`,
    `restore alone left both files byte-equal in ${s.restoreAloneByteEqual} of ${s.discards}; cat-file fallback used in ${s.fallbackUsed}, byte-equal after fallback in ${s.fallbackByteEqual}.`,
    `untouched op lines ${s.untouchedTotal}: blame ok ${s.untouchedBlameOk}, attribution ok ${s.untouchedAttributionOk}.`,
    `P1 counts refusals of the accepted input forms only (one entry per listed claim, or a complete map as long as the record). Deletions retired by a one-entry re-anchor: ${s.reanchoredDeletions}, anchor copies at most ${s.anchorCopiesMax}. Probe, not counted in P1: the dropped-claim map (the record shrunk by the deleted claim) was run on ${s.droppedClaimProbeRun} delete steps and refused on ${s.droppedClaimProbeRefused}.`,
    `attribution supplied as complete map in ${s.suppliedCompleteMap} steps and as affirmations only in ${s.suppliedAffirmations}; napl carried ${s.carriedByNaplEntries} entries itself.`,
  ].join(' ')
}

type Collected = {steps: StepRecord[]; discards: DiscardRecord[]}

async function collect(bin: string, runDir: string): Promise<Collected> {
  const stepsFile = join(runDir, 'steps.jsonl')
  const discardsFile = join(runDir, 'discards.jsonl')
  const sink = {
    step: (record: StepRecord) => appendFile(stepsFile, `${JSON.stringify(record)}\n`),
    discard: (record: DiscardRecord) => appendFile(discardsFile, `${JSON.stringify(record)}\n`),
  }
  const collected: Collected = {steps: [], discards: []}
  for (let index = 0; index < WORKSPACES; index++) {
    const run = await runWorkspace(await planFor(index, bin, runDir), sink)
    collected.steps.push(...run.steps)
    collected.discards.push(...run.discards)
  }
  return collected
}

function machine(): {cpuModel: string; cores: number; memGb: number} {
  return {
    cpuModel: cpus()[0]?.model ?? 'unknown',
    cores: cpus().length,
    memGb: Math.round((totalmem() / 2 ** 30) * 10) / 10,
  }
}

async function writeManifest(runDir: string, bin: string, runsDir: string, window: [Date, Date]): Promise<void> {
  const manifest = {
    v: 1,
    spike: 'S-04',
    sliceId: '0.25',
    startedAt: window[0].toISOString(),
    endedAt: window[1].toISOString(),
    repoSha: await repoSha(),
    naplBinSha256: await sha256(bin),
    node: process.version,
    machine: machine(),
    command: `NAPL_BIN=${bin} node apps/spike-rig/src/s04/main.ts --runs-dir ${resolve(runsDir)}`,
  }
  await writeFile(join(runDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
}

async function writeResult(runDir: string, runId: string, collected: Collected): Promise<PredicateResult[]> {
  const predicates = scoreRun(collected.steps, collected.discards)
  const result = {
    v: 1,
    runId,
    exit: decideExit(predicates),
    notes: notesFor(collected.steps, collected.discards),
    spike: 'S-04',
    limits: {
      workspaces: WORKSPACES,
      amendmentsPerWorkspace: AMENDMENTS_PER_WORKSPACE,
      steps: WORKSPACES * AMENDMENTS_PER_WORKSPACE,
      discardCases: DISCARD_CASES,
    },
    predicates,
  }
  await writeFile(join(runDir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`)
  await writeFile(
    join(runDir, 'summary.json'),
    `${JSON.stringify(summarise(collected.steps, collected.discards), null, 2)}\n`,
  )
  return predicates
}

function report(runDir: string, collected: Collected, predicates: PredicateResult[]): number {
  const validation = validateRun(runDir)
  const lines = [
    runDir,
    notesFor(collected.steps, collected.discards),
    ...predicates.map((entry) => JSON.stringify(entry)),
  ]
  const verdict = validation.ok ? 'ok' : validation.errors.join(' | ')
  process.stdout.write(`${lines.join('\n')}\nexit ${decideExit(predicates)}; validate-run ${verdict}\n`)
  return validation.ok ? 0 : 1
}

function flagValue(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  return index < 0 ? undefined : args[index + 1]
}

export async function runS04(args: readonly string[]): Promise<number> {
  const runsDir = flagValue(args, '--runs-dir')
  if (runsDir === undefined) {
    process.stderr.write('usage: s04 --runs-dir <dir> [--run-tag <tag>]\n')
    return 2
  }
  const bin = requireBin(process.env)
  const startedAt = new Date()
  const runId = `${stamp(startedAt)}-${flagValue(args, '--run-tag') ?? '0.25'}`
  const runDir = join(resolve(runsDir), runId)
  await mkdir(runDir, {recursive: true})
  const collected = await collect(bin, runDir)
  await writeManifest(runDir, bin, runsDir, [startedAt, new Date()])
  const predicates = await writeResult(runDir, runId, collected)
  return report(runDir, collected, predicates)
}
