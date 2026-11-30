import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {checkRunLogs} from './check.js'
import {parseSmokeArgs, runSmoke} from './smoke.js'

const EXIT = {pass: 0, fail: 1, undecided: 2, refused: 3, error: 4} as const

const USAGE = [
  'usage: node apps/spike-rig/src/s01/driver/main.ts check <runDir>',
  '       node apps/spike-rig/src/s01/driver/main.ts smoke <runDir> --pin <model> --prompts <smoke-v1.jsonl>',
  '            [--captures <dir>] [--turn-timeout-ms <ms>] [--grant H-01]',
  '',
].join('\n')

export type CliIo = {out: (text: string) => void; err: (text: string) => void}

const PROCESS_IO: CliIo = {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
}

function runCheck(runDir: string, io: CliIo): number {
  const dir = resolve(runDir)
  if (!existsSync(dir)) {
    io.err(`no run directory at ${dir}\n`)
    return EXIT.error
  }
  const outcome = checkRunLogs(dir)
  if (!outcome.ok) {
    for (const error of outcome.errors) io.err(`${error}\n`)
    return EXIT.refused
  }
  io.out(`ok ${dir}: ${outcome.files} logs, ${outcome.lines} records\n`)
  return EXIT.pass
}

function usageError(io: CliIo, error?: unknown): number {
  if (error !== undefined) io.err(`${error instanceof Error ? error.message : String(error)}\n`)
  io.err(USAGE)
  return EXIT.error
}

async function dispatch(args: readonly string[], io: CliIo): Promise<number> {
  const [command, ...rest] = args
  if (command === 'check') {
    const [runDir, ...extra] = rest
    return runDir === undefined || extra.length > 0 ? usageError(io) : runCheck(runDir, io)
  }
  if (command !== 'smoke') return usageError(io)
  const parsed = await Promise.resolve(rest)
    .then(parseSmokeArgs)
    .then(
      (smoke) => ({smoke}),
      (error: unknown) => ({error}),
    )
  return 'smoke' in parsed ? runSmoke(parsed.smoke, io) : usageError(io, parsed.error)
}

export async function runS01Driver(args: readonly string[], io: CliIo = PROCESS_IO): Promise<number> {
  try {
    return await dispatch(args, io)
  } catch (error) {
    io.err(`error: ${error instanceof Error ? error.message : String(error)}\n`)
    return EXIT.error
  }
}
