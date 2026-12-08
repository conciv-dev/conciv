import {mkdtemp, realpath} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {start, type Engine} from '@conciv/backend/start'
import {ConfigProvider} from 'effect'
import {harnessRegistry} from '@conciv/harness'
import type {HarnessAdapter} from '@conciv/harness'
import {CONNECT_FIRST_PORT, CONNECT_LAST_PORT} from '@conciv/types/connect-ports'
import {seedWorkspace} from './seed-workspace.js'
import {CONNECT_SYSTEM_PROMPT} from './system-prompt.js'
import type {PlainLog} from '@internal/log'
import {writeEventToStderr} from '@internal/log/server'
import {tryErrors} from '@conciv/errors'

const DEFAULT_ORIGIN = 'https://conciv.dev'

export type ConnectEvent =
  | {type: 'seeded'; seeded: boolean}
  | {type: 'started'; port: number; harness: string}
  | {type: 'client-connected'}

export type ConnectOpts = {
  token: string
  harness?: string
  workspace?: string
  origin?: string
  harnessAdapter?: HarnessAdapter
  log: PlainLog
  onEvent?: (event: ConnectEvent) => void
  onShutdown?: () => void
}

async function resolveWorkspace(workspace: string | undefined): Promise<string> {
  if (workspace !== undefined) {
    if (workspace !== '.') throw tryErrors.INVALID_WORKSPACE()
    return realpath(process.cwd())
  }
  return realpath(await mkdtemp(join(tmpdir(), 'conciv-connect-')))
}

function isAddressInUse(error: unknown): error is Error {
  return error instanceof Error && 'code' in error && error.code === 'EADDRINUSE'
}

function resolveAdapter(opts: ConnectOpts): HarnessAdapter {
  if (opts.harnessAdapter) return opts.harnessAdapter
  const id = opts.harness ?? 'claude'
  const registry = harnessRegistry(ConfigProvider.fromEnv({preserveEmptyStrings: true}), opts.log)
  const adapter = registry.get(id)
  if (adapter) return adapter
  const known = registry
    .list()
    .map((registered) => registered.id)
    .join(', ')
  throw tryErrors.UNKNOWN_HARNESS({id, known})
}

export async function runConnect(opts: ConnectOpts): Promise<Engine> {
  const adapter = resolveAdapter(opts)
  const root = await resolveWorkspace(opts.workspace)
  const onEvent = opts.onEvent ?? (() => {})
  if (opts.workspace === undefined) {
    const seeded = await seedWorkspace(opts.origin ?? DEFAULT_ORIGIN, root)
    onEvent({type: 'seeded', seeded})
  }
  let lastError: Error | undefined
  for (let port = CONNECT_FIRST_PORT; port <= CONNECT_LAST_PORT; port += 1) {
    try {
      const engine = await start({
        options: {harness: adapter.id, stateRoot: root, systemPrompt: CONNECT_SYSTEM_PROMPT},
        root,
        port: {exact: port},
        launchEditor: () => {},
        harness: adapter,
        accessToken: opts.token,
        allowedOrigins: [opts.origin ?? DEFAULT_ORIGIN],
        onClientRequest: () => onEvent({type: 'client-connected'}),
        onShutdown: opts.onShutdown,
        logDrain: writeEventToStderr,
      })
      onEvent({type: 'started', port: engine.port, harness: adapter.id})
      return engine
    } catch (error) {
      if (!isAddressInUse(error)) throw error
      lastError = error
    }
  }
  throw tryErrors.NO_FREE_PORT({first: CONNECT_FIRST_PORT, last: CONNECT_LAST_PORT, cause: lastError})
}
