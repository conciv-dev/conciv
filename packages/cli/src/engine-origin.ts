import {readFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {z} from 'zod'
import {differenceBy, partition} from 'es-toolkit'
import {checkEngines, concivHome} from '@conciv/home'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import {concivStateDir} from '@conciv/home/state-dir'
import {
  askAgain,
  askTabs,
  ENGINE_READ_MS,
  PROBE_MS,
  silence,
  type Named,
  type Silent,
  type TabAsk,
} from './engine-read.js'
import {cliErrors} from '@conciv/errors'

const DEFAULT_ENGINE_PORT = '5173'

const PortSchema = z.number().int().min(1).max(65535)

const EnvPortSchema = z.string().regex(/^\d+$/).transform(Number).pipe(PortSchema)

const ServerStateSchema = z.object({
  port: PortSchema,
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

function envPort(env: NodeJS.ProcessEnv): number | undefined {
  const raw = env.CONCIV_PORT
  if (raw === undefined) return undefined
  const read = EnvPortSchema.safeParse(raw)
  if (!read.success) {
    throw cliErrors.CONCIV_PORT_INVALID({raw})
  }
  return read.data
}

export async function localAddress(cwd: string, env: NodeJS.ProcessEnv): Promise<EngineAddress | undefined> {
  const discovered = await discoveredEngine(cwd)
  const port = envPort(env) ?? discovered?.port
  if (port === undefined) return undefined
  return scopedOrigin(port, env.CONCIV_TOKEN ?? discovered?.token)
}

export async function engineOrigin(
  cwd: string,
  env: NodeJS.ProcessEnv,
  target: {tab: BrowserTabId | null; session: SessionId | null},
): Promise<EngineOrigin> {
  const home = concivHome({env})
  if (target.tab !== null) return {...(await tabOwner(home, {tabId: target.tab})), outside: true}
  if (target.session !== null) return {...(await tabOwner(home, {sessionId: target.session})), outside: true}
  const local = await localAddress(cwd, env)
  if (local !== undefined) return {...local, outside: false}
  const first = await checkEngines(home, {timeoutMs: PROBE_MS})
  if (first.live.length === 0 && first.unreachable.length === 0) {
    return {...scopedOrigin(DEFAULT_ENGINE_PORT, env.CONCIV_TOKEN), outside: false}
  }
  const checked = first.live.length > 0 ? first : await askAgain(home, first.unreachable)
  const latest = checked.live.at(-1)
  if (latest === undefined) {
    throw cliErrors.NO_ENGINE_ANSWERED({silent: silence(checked.unreachable)})
  }
  return {origin: latest.apiBase, token: latest.token, outside: true}
}

function scopedOrigin(port: string | number, token: string | undefined): EngineAddress {
  return {origin: `http://127.0.0.1:${port}`, token}
}

async function tabOwner(home: string, named: Named): Promise<EngineAddress> {
  const tab = 'tabId' in named ? named.tabId : named.sessionId
  const first = await checkEngines(home, {timeoutMs: PROBE_MS})
  if (first.live.length === 0 && first.unreachable.length === 0) {
    throw cliErrors.NO_ENGINE_FOR_TAB({home})
  }
  const answers = await askTabs(first.live, named, PROBE_MS)
  const [settled, unsettled] = partition(answers, (answer) => answer.answer !== null)
  if (answers.some(isOpen) || (first.unreachable.length === 0 && unsettled.length === 0)) {
    return ownerAmong(tab, answers, first.unreachable)
  }
  const [second, retried] = await Promise.all([
    askAgain(home, first.unreachable),
    askTabs(
      unsettled.map((answer) => answer.row),
      named,
      ENGINE_READ_MS,
    ),
  ])
  const later = await askTabs(
    differenceBy(second.live, first.live, (row) => row.id),
    named,
    ENGINE_READ_MS,
  )
  return ownerAmong(tab, [...settled, ...retried, ...later], second.unreachable)
}

function isOpen(asked: TabAsk): boolean {
  return asked.answer?.open === true
}

function ownerAmong(tab: string, answers: TabAsk[], silent: Silent): EngineAddress {
  const owners = answers.filter(isOpen).map((answer) => answer.row)
  const [owner, ...others] = owners
  if (owner !== undefined && others.length === 0) return {origin: owner.apiBase, token: owner.token}
  if (owner !== undefined) {
    const roots = owners.map((row) => row.root).join(', ')
    throw cliErrors.TAB_ON_MANY_ENGINES({tab, count: owners.length, roots})
  }
  if (answers.length === 0) throw cliErrors.TAB_NOT_FOUND({tab, silent: silence(silent)})
  const failed = [
    ...answers.flatMap((answer) =>
      answer.answer === null ? [{root: answer.row.root, error: failureText(answer.failure)}] : [],
    ),
    ...silent,
  ]
  const unanswered = failed.length === 0 ? '' : `; ${silence(failed)}`
  throw cliErrors.TAB_NOT_OPEN({tab, count: answers.length, unanswered})
}

function failureText(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure)
}
