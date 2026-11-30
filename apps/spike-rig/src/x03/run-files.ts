import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync, writeFileSync} from 'node:fs'
import {cpus, totalmem} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {HAND_CHECKED_SHARE, PROMPT_EVENTS_MIN, type StageAScore} from './score.js'

const WORKTREE = fileURLToPath(new URL('../../../../', import.meta.url))

export function stamp(now: Date): string {
  const iso = now.toISOString()
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z`
}

function currentSha(): string {
  return execFileSync('git', ['rev-parse', 'HEAD'], {cwd: WORKTREE, encoding: 'utf8'}).trim()
}

function fileSha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

export type RunFilesInput = {
  runDir: string
  runId: string
  window: [Date, Date]
  command: string
  score: StageAScore
  naplBin?: string
  repoSha?: string
}

export function writeRunFiles(input: RunFilesInput): void {
  const manifest = {
    v: 1,
    spike: 'X-03',
    sliceId: '0.32',
    startedAt: input.window[0].toISOString(),
    endedAt: input.window[1].toISOString(),
    repoSha: input.repoSha ?? currentSha(),
    ...(input.naplBin === undefined ? {} : {naplBinSha256: fileSha256(input.naplBin)}),
    node: process.version,
    machine: {
      cpuModel: cpus()[0]?.model ?? 'unknown',
      cores: cpus().length,
      memGb: Math.round((totalmem() / 2 ** 30) * 10) / 10,
    },
    command: input.command,
  }
  const result = {
    v: 1,
    runId: input.runId,
    exit: input.score.exit,
    notes: input.score.notes,
    spike: 'X-03',
    stage: 'A',
    limits: {promptEventsMin: PROMPT_EVENTS_MIN, raters: 2, replayRuns: 2, handCheckedShare: HAND_CHECKED_SHARE},
    predicates: input.score.predicates,
  }
  writeFileSync(join(input.runDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  writeFileSync(join(input.runDir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`)
}
