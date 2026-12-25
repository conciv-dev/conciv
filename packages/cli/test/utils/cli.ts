import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdirSync} from 'node:fs'
import {rm} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {createServer} from 'node:net'
import {constants} from 'node:os'
import {join} from 'node:path'
import {stripVTControlCharacters} from 'node:util'
import {spawn as spawnTerminal} from '@lydell/node-pty'
import {isolatedEnv} from '@internal/vitest-config/isolated-env'
import {tempDir} from '@internal/vitest-config/temp-dir'

const CLI_DEADLINE_MS = 60_000

export type CliEngine = {address: {apiBase: string; token: string}; home: string}

export type CliOptions = {cwd?: string; env?: Record<string, string>; engine?: CliEngine}

export type CliRun = {stdout: string; stderr: string; exitCode: number}

function exitCode(code: number | null, signal: NodeJS.Signals | null): number {
  if (code !== null) return code
  return 128 + (signal === null ? 0 : constants.signals[signal])
}

async function closedPort(): Promise<string> {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  server.close()
  await once(server, 'close')
  if (address === null || typeof address === 'string')
    throw new Error('the kit could not open a local port for the CLI')
  return String(address.port)
}

async function engineEnv(options: CliOptions): Promise<Record<string, string>> {
  if (options.engine !== undefined) {
    const {apiBase, token} = options.engine.address
    return {CONCIV_PORT: new URL(apiBase).port, CONCIV_TOKEN: token, CONCIV_HOME: options.engine.home}
  }
  if (options.cwd !== undefined || options.env?.CONCIV_PORT !== undefined) return {}
  return {CONCIV_PORT: await closedPort()}
}

function childEnv(home: string, reach: Record<string, string>, options: CliOptions): NodeJS.ProcessEnv {
  const temporary = join(home, 'tmp')
  mkdirSync(temporary, {recursive: true})
  return {...isolatedEnv(process.env, home, temporary), ...reach, ...options.env}
}

function cliBin(): string {
  return createRequire(import.meta.url).resolve('@conciv/cli/bin')
}

function runChild(args: string[], options: CliOptions, home: string, reach: Record<string, string>): Promise<CliRun> {
  const child = spawn(process.execPath, [cliBin(), ...args], {
    cwd: options.cwd ?? home,
    env: childEnv(home, reach, options),
    stdio: ['ignore', 'pipe', 'pipe'],
    signal: AbortSignal.timeout(CLI_DEADLINE_MS),
  })
  const stdout: string[] = []
  const stderr: string[] = []
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => stdout.push(chunk))
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => stderr.push(chunk))
  const failure: {error?: Error} = {}
  const {promise, resolve, reject} = Promise.withResolvers<CliRun>()
  child.on('error', (error) => {
    failure.error =
      error.name === 'AbortError'
        ? new Error(`the conciv CLI gave no result within ${CLI_DEADLINE_MS}ms`, {cause: error})
        : error
  })
  child.on('close', (code, signal) => {
    if (failure.error !== undefined) reject(failure.error)
    else resolve({stdout: stdout.join(''), stderr: stderr.join(''), exitCode: exitCode(code, signal)})
  })
  return promise
}

export async function cli(args: string[], options: CliOptions = {}): Promise<CliRun> {
  if (options.engine !== undefined) return runChild(args, options, options.engine.home, await engineEnv(options))
  const home = tempDir('conciv-cli-')
  try {
    return await runChild(args, options, home, await engineEnv(options))
  } finally {
    await rm(home, {recursive: true, force: true, maxRetries: 10, retryDelay: 50})
  }
}

type TerminalRun = {lines: string[]; exitCode: number}

export async function cliInTerminal(args: string[], engine: CliEngine): Promise<TerminalRun> {
  const terminal = spawnTerminal(process.execPath, [cliBin(), ...args], {
    cols: 110,
    rows: 40,
    cwd: engine.home,
    env: childEnv(engine.home, await engineEnv({engine}), {}),
  })
  const output: string[] = []
  terminal.onData((chunk) => output.push(chunk))
  const {exitCode: code} = await new Promise<{exitCode: number}>((resolve) => terminal.onExit(resolve))
  return {lines: stripVTControlCharacters(output.join('')).trimEnd().split(/\r?\n/), exitCode: code}
}
