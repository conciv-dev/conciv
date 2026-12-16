import {ORPCError, safe} from '@orpc/client'
import {z} from 'zod'
import {HarnessSessionId, isSessionId, type BrowserTabId, type SessionId} from '@conciv/types/chat-types'
import {makeRpcClient, type EngineClient, type RpcClientContext} from '@conciv/client'
import {contractCode, ENGINE_ERROR_STATUS, ErrorDetailSchema, WherePositionSchema} from '@conciv/protocol'
import {initContributions} from '@conciv/harness/init/registry'
import {INIT_HARNESS_IDS, type InitHarnessId} from '@conciv/types/harness-types'
import type {JsonOutcome} from './envelope.js'
import {engineOrigin} from './engine-origin.js'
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

export function declaredSessionId(env: NodeJS.ProcessEnv = process.env): SessionId | null {
  const raw = env.CONCIV_SESSION_ID?.trim()
  if (!raw) return null
  if (!isSessionId(raw)) {
    throw cliErrors.SESSION_ID_INVALID({raw})
  }
  return raw
}

const processSession: {id: SessionId | null} = {id: null}

async function sessionId(origin: string, token: string | undefined): Promise<SessionId> {
  const held = processSession.id
  if (held !== null) return held
  const resolved = await makeRpcClient(origin, {token}).sessions.resolve({})
  processSession.id = resolved.sessionId
  return resolved.sessionId
}

export type CliTarget = {tab: BrowserTabId | null; session: SessionId | null}

type RpcCall<Answer> = (rpc: EngineClient) => Promise<Answer>

type EngineOrigin = Awaited<ReturnType<typeof engineOrigin>>

function whoCalls(env: NodeJS.ProcessEnv, call: {target: CliTarget; outside: boolean}): RpcClientContext {
  const declared = declaredSessionId(env)
  const session = call.target.session ?? declared
  const named = {
    ...(session === null ? {} : {concivSessionId: session}),
    ...(call.target.tab === null ? {} : {concivBrowserTab: call.target.tab}),
  }
  const agent = callingAgent(env)
  if (declared === null && agent !== undefined)
    return {...named, concivOrigin: 'hub', concivClient: agent, concivHarnessSessionId: agentSessionId(agent, env)}
  if (call.outside) return {...named, concivOrigin: 'hub', concivClient: agent ?? TERMINAL_CLIENT}
  return named
}

async function callerContext(engine: EngineOrigin, target: CliTarget): Promise<RpcClientContext> {
  const caller = whoCalls(process.env, {target, outside: engine.outside})
  if (caller.concivSessionId !== undefined || caller.concivOrigin !== undefined) return caller
  return {...caller, concivSessionId: await sessionId(engine.origin, engine.token)}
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
  const engine = await engineOrigin(process.cwd(), process.env, target)
  const answer = callerContext(engine, target).then((context) =>
    call(makeRpcClient(engine.origin, {token: engine.token, context})),
  )
  return {report: 'json', data: await engineAnswer(engine.origin, answer, where)}
}

function callingAgent(env: NodeJS.ProcessEnv): InitHarnessId | undefined {
  return INIT_HARNESS_IDS.find((id) => {
    const variable = initContributions[id].hub?.shellEnv
    return variable !== undefined && Boolean(env[variable])
  })
}

function agentSessionId(agent: InitHarnessId, env: NodeJS.ProcessEnv): HarnessSessionId | undefined {
  const variable = initContributions[agent].hub?.sessionEnv
  return HarnessSessionId.safeParse(variable === undefined ? undefined : env[variable]?.trim()).data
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
