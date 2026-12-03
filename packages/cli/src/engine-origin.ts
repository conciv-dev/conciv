import {readFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {z} from 'zod'
import {checkEngines, concivHome} from '@conciv/home'
import type {SessionId} from '@conciv/types/chat-types'
import {concivStateDir} from '@conciv/types/state-types'
import {askAgain, callingAgent, makeEngineReach, PROBE_MS, silence} from './engine-read.js'
import {cliErrors} from '@conciv/errors'

const DEFAULT_ENGINE_PORT = '5173'

const ServerStateSchema = z.object({
  port: z.number().int().min(1).max(65535),
  token: z.string().min(1).optional(),
})

type ServerState = z.infer<typeof ServerStateSchema> & {stateDir: string}

async function recordedState(directory: string): Promise<ServerState | undefined> {
  const stateDir = concivStateDir(directory)
  try {
    const parsed = ServerStateSchema.safeParse(JSON.parse(await readFile(join(stateDir, 'server.json'), 'utf8')))
    return parsed.success ? {...parsed.data, stateDir} : undefined
  } catch {
    return undefined
  }
}

export async function discoveredEngine(directory: string): Promise<ServerState | undefined> {
  const state = await recordedState(directory)
  if (state !== undefined) return state
  const parent = dirname(directory)
  if (parent === directory) return undefined
  return discoveredEngine(parent)
}

type EngineAddress = {origin: string; token: string | undefined}

type EngineOrigin = EngineAddress & {outside: boolean}

export async function engineOrigin(cwd: string, env: NodeJS.ProcessEnv, tab: SessionId | null): Promise<EngineOrigin> {
  const home = concivHome({env})
  if (tab !== null) {
    await using reach = makeEngineReach(home, callingAgent(env))
    const {row} = await reach.tabOwner(tab)
    return {origin: row.apiBase, token: row.token, outside: true}
  }
  const discovered = await discoveredEngine(cwd)
  const port = env.CONCIV_PORT ?? discovered?.port
  const token = env.CONCIV_TOKEN ?? discovered?.token
  if (port !== undefined) return {...scopedOrigin(port, token), outside: false}
  const first = await checkEngines(home, {timeoutMs: PROBE_MS})
  if (first.live.length === 0 && first.unreachable.length === 0) {
    return {...scopedOrigin(DEFAULT_ENGINE_PORT, token), outside: false}
  }
  const checked = first.live.length > 0 ? first : await askAgain(home, first.unreachable)
  const latest = checked.live.at(-1)
  if (latest === undefined) {
    throw cliErrors.NO_ENGINE_ANSWERED({silent: silence(checked.unreachable)})
  }
  return {origin: latest.apiBase, token: latest.token, outside: true}
}

export function scopedOrigin(port: string | number, token: string | undefined): EngineAddress {
  return {origin: `http://127.0.0.1:${port}`, token}
}
