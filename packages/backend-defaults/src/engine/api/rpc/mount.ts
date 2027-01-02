import {z} from 'zod'
import type {McpVars} from '../mcp.js'
import {Log} from '@internal/log/effect'
import type {Tracer} from '../../../ai.js'
import {hubOrigin} from '../call-trace.js'
import type {ChatPlane} from '../../../index.js'
import type {createHubInstaller} from './hub.js'
import {resolveCaller} from '../call-session.js'
import type {HarnessAdapter} from '@conciv/harness'
import type {AuthRouter} from '../../engine-login.js'
import type {ProjectDeps} from '../../lib/project.js'
import type * as EventFeed from '../../event-feed.js'
import type {ChatTool} from '@conciv/types/chat-types'
import type {ConcivDb} from '../../../db/connection.js'
import type {ConcivServerTool} from '../../../tools.js'
import type {EngineRuntime} from '../../lib/logging.js'
import {contract, isCatalogError} from '@conciv/protocol'
import type {RowScope} from '../../sessions/session-rows.js'
import type * as Tab from '@conciv/backend-app-api/core/tab'
import type * as Job from '@conciv/backend-app-api/core/job'
import type * as History from '../../../core/history/history.js'
import type {PersistentPtys} from '../../pty/persistent-ptys.js'
import type {SessionSearch} from '../../sessions/session-search.js'
import type * as Settings from '../../settings/settings-storage.js'
import {Context, Effect, type ManagedRuntime, Option} from 'effect'
import type * as Identifier from '@conciv/protocol/schema/identifier'
import {implement, type Implementer, type ORPCError} from '@orpc/server'
import type * as LogStore from '../../../util/observability/log-store.js'
import {type AuditableLogger, EvlogError, type RequestLogger} from 'evlog'
import type {CoreRuntime, SessionScope} from '../../runtime/scope-types.js'
import {answerCatalogErrors} from '@conciv/backend-app-api/core/rpc-errors'
import {causeFrom, engineErrors, sessionErrors, tabErrors} from '@conciv/errors'
import type {FileSystem, SessionInbox, SkillInstructions} from '../../../index.js'
import {type EffectWrapOptions, middlewareGen, type WithEffectContext} from '@orpc/effect'
import {type RpcContext, rpcHeader, type RpcShownPage, type RpcSocketTrust} from '@conciv/types/rpc-types'
import {EvlogLogger, type EvlogLoggerContext, type LogSettings, type UnitRuntime} from '@internal/log/server'
import {
  BrowserTabId,
  CONCIV_HARNESS_SESSION_HEADER,
  CONCIV_SESSION_HEADER,
  type HarnessSessionId,
  isHarnessSessionId,
  isSessionId,
  SessionId,
} from '@conciv/types/chat-types'
import type {
  Agent,
  Bus,
  ConfigPolicy,
  Credential,
  Database,
  EventJournal,
  Form,
  InstructionEntry,
  Integration,
  KV,
  Location,
  Mcp,
  Permission,
  PermissionSaved,
  Plugin,
  PluginHooks,
  Rpc,
  Session,
  Skill,
  Tool,
} from '@conciv/backend-app-api'

export type EngineServices =
  | Tool.Interface
  | Permission.Interface
  | Agent.Interface
  | Mcp.Interface
  | PermissionSaved.Interface
  | Permission.SessionsInterface
  | PluginHooks.Interface
  | Rpc.Interface
  | KV.Interface
  | InstructionEntry.Interface
  | Skill.Interface
  | SkillInstructions.Interface
  | Bus.Interface
  | EventJournal.Interface
  | Location.Interface
  | Plugin.Interface
  | Database.Interface
  | EventFeed.Interface
  | FileSystem.Interface
  | SessionInbox.Interface
  | Session.Interface
  | Tab.Interface
  | Tab.PageFacts
  | History.Interface
  | Job.Interface
  | LogSettings.Interface
  | LogStore.Interface
  | Identifier.Maker
  | Credential.Interface
  | Integration.Interface
  | Form.Interface
  | readonly ConfigPolicy.Info[]

export type PluginHost = UnitRuntime<EngineServices> &
  Pick<ManagedRuntime.ManagedRuntime<EngineServices, EvlogError>, 'context' | 'contextEffect' | 'scope' | 'dispose'>

export type EngineRpcContext = RpcContext & EvlogLoggerContext & WithEffectContext<EngineServices>

export type ChatContext = {
  defaultHarness: HarnessAdapter
  harnesses: readonly HarnessAdapter[]
  harnessFor: (sessionId: SessionId) => Effect.Effect<HarnessAdapter, EvlogError>
  cwd: string
  agentToken: string
  db: ConcivDb
  rows: RowScope
  plane: ChatPlane
  signal: AbortSignal
  runtime: EngineRuntime
  tracer: Tracer | undefined
}

export type RpcDeps = {
  chat: ChatContext
  tools: (sessionId: SessionId) => Effect.Effect<ChatTool[], EvlogError>
  runtime: CoreRuntime
  allowedOrigins: ReadonlySet<string>
  auth: AuthRouter
  admitOutside: (
    scope: SessionScope,
    caller: {client: string | null; browserTabId: BrowserTabId | null},
  ) => Effect.Effect<string | null, EvlogError>
  search: SessionSearch
  settings: Settings.Interface
  hub: ReturnType<typeof createHubInstaller>
  assist: (sessionId: SessionId) => readonly ConcivServerTool[]
  code: McpVars['mcp']
  project: ProjectDeps
  pluginHost: PluginHost
  eventHeartbeatIntervalMs?: number
  ptys: PersistentPtys
}

export const os: Implementer<typeof contract, EngineRpcContext> = implement(contract).$context<EngineRpcContext>()

function catalogFailure(failure: unknown): unknown {
  if (isCatalogError(sessionErrors._prefix, failure) && failure.code === sessionErrors.NOT_FOUND.code)
    return engineErrors.NOT_FOUND({cause: failure})
  if (isCatalogError(sessionErrors._prefix, failure) && failure.code === sessionErrors.DELETED.code)
    return engineErrors.DELETED({cause: failure})
  if (isCatalogError(tabErrors._prefix, failure))
    return engineErrors.UNAVAILABLE({message: failure.message, cause: failure})
  return failure
}

function recordEngineError(options: EffectWrapOptions) {
  return (failure: EvlogError, answer: ORPCError<string, unknown>): Effect.Effect<void> => {
    const recorded = Effect.serviceOption(EvlogLogger).pipe(
      Effect.map(Option.map((logger) => logger.set({error: {code: failure.code, why: failure.why, fix: failure.fix}}))),
      Effect.asVoid,
    )
    if (answer.code !== 'INTERNAL_SERVER_ERROR') return recorded
    return recorded.pipe(
      Effect.andThen(Log.error('an engine error the procedure does not declare', {path: options.path, cause: failure})),
    )
  }
}

function wrapEngineEffect<A>(effect: Effect.Effect<A, unknown>, options: EffectWrapOptions): Effect.Effect<A, unknown> {
  return effect.pipe(
    Effect.mapError(catalogFailure),
    answerCatalogErrors(engineErrors._prefix, options.procedure['~orpc'].errorMap, recordEngineError(options)),
  )
}

function isAuditable(logger: RequestLogger): logger is AuditableLogger {
  return typeof Reflect.get(logger, 'audit') === 'function'
}

export function makeCallContext(
  host: PluginHost,
): (logger: RequestLogger | undefined) => Promise<WithEffectContext<EngineServices>> {
  return async (logger) => {
    const services = await host.context()
    const call = logger !== undefined && isAuditable(logger) ? Context.add(services, EvlogLogger, logger) : services
    return {'effect/context': call, 'effect/wrap': wrapEngineEffect}
  }
}

function headerSessionId(context: RpcContext): Effect.Effect<SessionId | null, EvlogError> {
  const raw = rpcHeader(context, CONCIV_SESSION_HEADER)?.trim()
  if (!raw) return Effect.succeed(null)
  if (isSessionId(raw)) return Effect.succeed(raw)
  return Effect.fail(
    engineErrors.BAD_REQUEST({message: `the ${CONCIV_SESSION_HEADER} header carries a malformed session id`}),
  )
}

function hasPageEffect(
  settled: RpcSocketTrust['settled'],
): settled is RpcSocketTrust['settled'] & {ready: Effect.Effect<RpcShownPage | null>} {
  return 'ready' in settled && Effect.isEffect(settled.ready)
}

const callerShown = Effect.fn('core.rpc.callerShown')(function* ({socket}: RpcContext) {
  if (!socket) return null
  if (hasPageEffect(socket.settled)) return yield* socket.settled.ready
  return yield* Effect.tryPromise({
    try: () => socket.settled(),
    catch: (cause: unknown) =>
      EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.TAB_REGISTRATION_FAILED(causeFrom(cause)),
  })
})

export function callerPage(context: RpcContext) {
  return callerShown(context).pipe(Effect.map((shown) => shown?.page ?? null))
}

export function callerHolder(context: RpcContext) {
  return callerShown(context).pipe(Effect.map((shown) => shown?.holder ?? null))
}

export function headerNativeId(context: RpcContext): Effect.Effect<HarnessSessionId | null, EvlogError> {
  const raw = rpcHeader(context, CONCIV_HARNESS_SESSION_HEADER)?.trim()
  if (!raw) return Effect.succeed(null)
  if (isHarnessSessionId(raw)) return Effect.succeed(raw)
  return Effect.fail(
    engineErrors.BAD_REQUEST({
      message: `the ${CONCIV_HARNESS_SESSION_HEADER} header carries a malformed harness session id`,
    }),
  )
}

export function callerScope(deps: RpcDeps, context: RpcContext): Effect.Effect<SessionScope, EvlogError> {
  return headerSessionId(context).pipe(
    Effect.flatMap((sessionId) => {
      const hub = hubOrigin((header) => rpcHeader(context, header))
      if (sessionId === null && hub === null)
        return Effect.fail(
          engineErrors.BAD_REQUEST({
            message: `this procedure acts on behalf of one session and the caller sent no ${CONCIV_SESSION_HEADER} header; resolve a session with sessions.resolve and send it on every call`,
            fix: `resolve a session with sessions.resolve and send its id in the ${CONCIV_SESSION_HEADER} header`,
          }),
        )
      return headerNativeId(context).pipe(
        Effect.flatMap((nativeId) => resolveCaller(deps.code, {session: sessionId, nativeId, hub})),
        Effect.flatMap((caller) => caller.open),
      )
    }),
  )
}

const NamedSessionSchema = z.object({sessionId: SessionId})

const NamedPageSchema = z.object({tabId: BrowserTabId})

function namedPage(input: unknown): BrowserTabId | null {
  return NamedPageSchema.safeParse(input).data?.tabId ?? null
}

export function makeToolCallOs(deps: RpcDeps): SessionOs {
  return os.use(
    middlewareGen(function* ({context, next}, input) {
      const scope = yield* callerScope(deps, context)
      const named = namedPage(input)
      const browserTabId = named ?? (yield* callerPage(context))
      return yield* next({context: {session: scope, browserTabId}})
    }),
  )
}

const ADMITTED_INSIDE_THE_TOOL: readonly string[] = ['registry.invoke']

export function admitOutsideCall(
  deps: RpcDeps,
  call: {context: RpcContext; session: SessionScope; procedure: string; browserTabId: BrowserTabId | null},
): Effect.Effect<void, EvlogError> {
  const hub = hubOrigin((header) => rpcHeader(call.context, header))
  if (hub === null) return Effect.void
  return refuseOutside(deps, hub.client, call.procedure).pipe(Effect.andThen(admitHubCaller(deps, call)))
}

const DECIDING_PROCEDURES: readonly string[] = ['chat.permissionDecision']

const OUTSIDE_DECISION_REFUSAL = "outside agents can't answer permission requests; decide it in the tab"

const HUB_PROCEDURES: readonly string[] = ['meta.connectHub', 'meta.disconnectHub']

const OUTSIDE_HUB_REFUSAL = "outside agents can't connect or disconnect agents; do it in the tab"

const EVENT_PROCEDURES: readonly string[] = ['event.subscribe', 'chat.join']

const OUTSIDE_EVENT_REFUSAL = "outside agents can't read the engine's event stream"

const PLUGIN_PROCEDURES: readonly string[] = [
  'plugin.invoke',
  'plugin.list',
  'plugin.experimental',
  'plugin.experimentalChunk',
  'skill.list',
  'agent.list',
  'fs.find',
]

const OUTSIDE_PLUGIN_REFUSAL = "outside agents can't use plugin routes; use the plugin in the tab"

const PTY_PROCEDURES: readonly string[] = [
  'experimental.persistentPty.create',
  'experimental.persistentPty.remove',
  'experimental.persistentPty.output',
  'experimental.persistentPty.write',
  'experimental.persistentPty.resize',
  'experimental.persistentPty.inject',
]

const OUTSIDE_PTY_REFUSAL = "outside agents can't use the session terminal; use it in the tab"

const WIDGET_LOG_PROCEDURES: readonly string[] = ['logs.write']

const OUTSIDE_WIDGET_LOG_REFUSAL = "outside agents can't write the widget's logs"

const WIDGET_HISTORY_PROCEDURES: readonly string[] = ['history.read', 'history.append']

const OUTSIDE_WIDGET_HISTORY_REFUSAL = "outside agents can't read or write the widget's history"

export function makeHubAdmission(deps: RpcDeps) {
  return middlewareGen<EngineRpcContext>(function* ({context, next, path}, input) {
    const hub = hubOrigin((header) => rpcHeader(context, header))
    const procedure = path.join('.')
    if (hub !== null && !ADMITTED_INSIDE_THE_TOOL.includes(procedure)) yield* refuseOutside(deps, hub.client, procedure)
    const named = NamedSessionSchema.safeParse(input)
    if (named.success)
      yield* admitHubCaller(deps, {
        context,
        session: deps.runtime.forSession(named.data.sessionId),
        browserTabId: namedPage(input),
      })
    return yield* next()
  })
}

function approvalDenied(message: string): Effect.Effect<never, EvlogError> {
  return Effect.fail(engineErrors.APPROVAL_DENIED({message}))
}

function outsideRefusal(procedure: string): string | null {
  if (DECIDING_PROCEDURES.includes(procedure)) return OUTSIDE_DECISION_REFUSAL
  if (HUB_PROCEDURES.includes(procedure)) return OUTSIDE_HUB_REFUSAL
  if (EVENT_PROCEDURES.includes(procedure)) return OUTSIDE_EVENT_REFUSAL
  if (PLUGIN_PROCEDURES.includes(procedure)) return OUTSIDE_PLUGIN_REFUSAL
  if (PTY_PROCEDURES.includes(procedure)) return OUTSIDE_PTY_REFUSAL
  if (WIDGET_LOG_PROCEDURES.includes(procedure)) return OUTSIDE_WIDGET_LOG_REFUSAL
  if (WIDGET_HISTORY_PROCEDURES.includes(procedure)) return OUTSIDE_WIDGET_HISTORY_REFUSAL
  return null
}

function refuseOutside(deps: RpcDeps, client: string | null, procedure: string): Effect.Effect<void, EvlogError> {
  return Effect.gen(function* () {
    const disconnected = yield* deps.hub.refusal(client)
    if (disconnected !== null) return yield* approvalDenied(disconnected)
    const refused = outsideRefusal(procedure)
    if (refused !== null) return yield* approvalDenied(refused)
  })
}

function admitHubCaller(
  deps: RpcDeps,
  call: {context: RpcContext; session: SessionScope; browserTabId: BrowserTabId | null},
): Effect.Effect<void, EvlogError> {
  const hub = hubOrigin((header) => rpcHeader(call.context, header))
  if (hub === null) return Effect.void
  return Effect.gen(function* () {
    const refusal =
      (yield* deps.admitOutside(call.session, {client: hub.client, browserTabId: call.browserTabId})) ??
      (yield* deps.hub.refusal(hub.client))
    if (refusal !== null) return yield* approvalDenied(refusal)
  })
}

export type SessionOs = ReturnType<typeof os.use<{session: SessionScope; browserTabId: BrowserTabId | null}>>
