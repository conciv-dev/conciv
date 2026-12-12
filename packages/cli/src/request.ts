import {ORPCError, safe} from '@orpc/client'
import {z} from 'zod'
import {
  CONCIV_CLIENT_HEADER,
  CONCIV_ORIGIN_HEADER,
  CONCIV_SESSION_HEADER,
  isSessionId,
  type SessionId,
} from '@conciv/types/chat-types'
import {makeRpcClient, type EngineClient} from '@conciv/client'
import {contractCode, ENGINE_ERROR_STATUS, ErrorDetailSchema, WherePositionSchema} from '@conciv/protocol'
import {initContributions} from '@conciv/harness/init/registry'
import {INIT_HARNESS_IDS} from '@conciv/types/harness-types'
import type {JsonOutcome} from './envelope.js'
import type {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {engineOrigin, type EngineOrigin} from './engine-origin.js'
import {ENGINE_READ_MS, isOpenRow, readProjectTabs, type TabRow} from './engine-read.js'
import type {Rejection, RpcFields} from './failure.js'
import {cliErrors, engineErrors} from '@conciv/errors'

const OFFLINE_CODES = [
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
]

const MAX_CAUSE_DEPTH = 5

const TERMINAL_CLIENT = 'terminal'

const LinkSchema = z.object({code: z.string().optional(), message: z.string().optional(), cause: z.unknown()})

const PLUGIN_RPC_CODES: readonly string[] = [
  contractCode(engineErrors.PLUGIN_RPC),
  contractCode(engineErrors.PLUGIN_RPC_INTERNAL),
]

const PluginFailureSchema = z.object({type: z.string(), data: z.unknown().optional()})

export function declaredSessionId(): SessionId | null {
  const raw = process.env.CONCIV_SESSION_ID?.trim()
  if (!raw) return null
  if (!isSessionId(raw)) {
    throw cliErrors.SESSION_ID_INVALID({raw})
  }
  return raw
}

const processSession: {id: SessionId | null} = {id: null}

async function sessionId(origin: string, token: string | undefined): Promise<SessionId> {
  const declared = declaredSessionId()
  if (declared !== null) return declared
  const held = processSession.id
  if (held !== null) return held
  const resolved = await makeRpcClient(origin, {token}).sessions.resolve({})
  processSession.id = resolved.sessionId
  return resolved.sessionId
}

export type CliTarget = {tab: BrowserTabId | null}

type RpcCall<Answer> = (rpc: EngineClient, sessionId: SessionId) => Promise<Answer>

type TabCall<Answer> = (rpc: EngineClient, tab: BrowserTabId) => Promise<Answer>

type PlacedTab = {engine: EngineOrigin; tab: BrowserTabId}

async function withSession<Answer>(engine: EngineOrigin, call: RpcCall<Answer>): Promise<Answer> {
  const id = engine.tabSession ?? (await sessionId(engine.origin, engine.token))
  const session = {[CONCIV_SESSION_HEADER]: id}
  const hub = {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: callingAgent(process.env)}
  return call(
    makeRpcClient(engine.origin, {token: engine.token, headers: engine.outside ? {...session, ...hub} : session}),
    id,
  )
}

export async function engineAnswer<Answer>(origin: string, pending: Promise<Answer>, where?: string): Promise<Answer> {
  const result = await safe(pending)
  if (result.isSuccess) return result.data
  if (rejectedByServer(result.error)) throw rpcFailure(result.error, where)
  if (offline(result.error, 0)) throw offlineFailure(origin)
  throw result.error
}

export async function runRpc<Answer>(
  target: CliTarget,
  call: RpcCall<Answer>,
  where?: string,
): Promise<JsonOutcome<Answer>> {
  const engine = await engineOrigin(process.cwd(), process.env, target.tab)
  return {report: 'json', data: await engineAnswer(engine.origin, withSession(engine, call), where)}
}

export async function runInTab<Answer>(
  target: CliTarget,
  call: TabCall<Answer>,
  where?: string,
): Promise<JsonOutcome<Answer>> {
  const engine = await engineOrigin(process.cwd(), process.env, target.tab)
  const placed = target.tab === null ? await onlyOpenTab(engine) : {engine, tab: target.tab}
  const answer = withSession(placed.engine, (rpc) => call(rpc, placed.tab))
  return {report: 'json', data: await engineAnswer(engine.origin, answer, where)}
}

async function onlyOpenTab(engine: EngineOrigin): Promise<PlacedTab> {
  const {rows, signIn} = await engineAnswer(
    engine.origin,
    readProjectTabs(engine.origin, engine.token ?? '', ENGINE_READ_MS),
  )
  const open = rows.filter(isOpenRow)
  const [only, ...more] = open
  if (only?.session !== undefined && more.length === 0)
    return {engine: {...engine, outside: true, tabSession: only.session}, tab: only.tab}
  if (only !== undefined) throw cliErrors.TAB_TO_PICK({count: open.length, tabs: open.map(tabLine).join('; ')})
  const waiting = rows.flatMap((row) => (row.authorize === undefined ? [] : [`${tabLine(row)}: ${row.authorize}`]))
  throw cliErrors.NO_TAB_OPEN({next: waiting.length > 0 ? waiting.join('; ') : (signIn?.next ?? '')})
}

function tabLine(row: TabRow): string {
  const shown = [row.href, row.state, row.opener === undefined ? undefined : `opener ${row.opener}`]
  return `${row.tab} (${shown.filter((part) => part !== undefined).join(', ')})`
}

function callingAgent(env: NodeJS.ProcessEnv): string {
  const shellEnv = (id: (typeof INIT_HARNESS_IDS)[number]) => initContributions[id].hub?.shellEnv
  return (
    INIT_HARNESS_IDS.find((id) => {
      const variable = shellEnv(id)
      return variable !== undefined && Boolean(env[variable])
    }) ?? TERMINAL_CLIENT
  )
}

function rejectedByServer(error: unknown): error is ORPCError<string, unknown> {
  if (!(error instanceof ORPCError)) return false
  return error.defined || clientError(ENGINE_ERROR_STATUS[error.code])
}

function clientError(status: number | undefined): boolean {
  return status !== undefined && status >= 400 && status < 500
}

function rpcFields(error: ORPCError<string, unknown>): RpcFields {
  if (!PLUGIN_RPC_CODES.includes(error.code))
    return {code: error.code, ...WherePositionSchema.safeParse(error.data).data}
  const plugin = PluginFailureSchema.safeParse(error.data)
  return plugin.success ? {code: error.code, type: plugin.data.type, data: plugin.data.data} : {code: error.code}
}

function rpcFailure(error: ORPCError<string, unknown>, where: string | undefined): Error {
  const detail = ErrorDetailSchema.safeParse(error.data).data
  return cliErrors.RPC_REJECTED({
    message: error.message,
    why: detail?.why,
    fix: detail?.fix,
    internal: {rpc: rpcFields(error), where} satisfies Rejection,
  })
}

function offlineFailure(origin: string): Error {
  return cliErrors.OFFLINE({host: new URL(origin).host})
}

function offline(error: unknown, depth: number): boolean {
  if (depth > MAX_CAUSE_DEPTH) return false
  const link = LinkSchema.safeParse(error)
  if (!link.success) return false
  if (link.data.code !== undefined && OFFLINE_CODES.includes(link.data.code)) return true
  if (link.data.message === 'fetch failed') return true
  return offline(link.data.cause, depth + 1)
}
