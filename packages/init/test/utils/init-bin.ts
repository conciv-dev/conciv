import {spawn} from 'node:child_process'
import {mkdirSync} from 'node:fs'
import {rm} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {isolatedEnv} from '@internal/vitest-config/isolated-env'
import {tempDir} from '@internal/vitest-config/temp-dir'

const INIT_DEADLINE_MS = 60_000

export type InitRun = {stdout: string; stderr: string; exitCode: number | null}

function runChild(args: string[], cwd: string, home: string): Promise<InitRun> {
  const temporary = join(home, 'tmp')
  mkdirSync(temporary, {recursive: true})
  const bin = createRequire(import.meta.url).resolve('@conciv/init/bin')
  const child = spawn(process.execPath, [bin, ...args], {
    cwd,
    env: isolatedEnv(process.env, home, temporary),
    stdio: ['ignore', 'pipe', 'pipe'],
    signal: AbortSignal.timeout(INIT_DEADLINE_MS),
  })
  const stdout: string[] = []
  const stderr: string[] = []
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => stdout.push(chunk))
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => stderr.push(chunk))
  const {promise, resolve, reject} = Promise.withResolvers<InitRun>()
  child.on('error', reject)
  child.on('close', (code) => resolve({stdout: stdout.join(''), stderr: stderr.join(''), exitCode: code}))
  return promise
}

export async function runInitBin(args: string[], cwd: string): Promise<InitRun> {
  const home = tempDir('conciv-init-')
  try {
    return await runChild(args, cwd, home)
  } finally {
    await rm(home, {recursive: true, force: true, maxRetries: 10, retryDelay: 50})
  }
}
