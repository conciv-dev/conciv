import {handlerGen} from '@orpc/effect'
import {z} from 'zod'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {ORPCError, withEventMeta, type ContractedRouter} from '@orpc/server'
import {EvlogError} from 'evlog'
import {asc, eq, sql} from 'drizzle-orm'
import type {HarnessAdapter} from '@conciv/harness'
import {drafts, markers} from '../../../db/schema.js'
import {Cause, Effect, Exit, Option, Result, Stream, Queue} from 'effect'
import type {TtySession} from '../../pty/pty-sessions.js'
import {Agent, Event, Location, Permission, Plugin, Rpc, Skill, Tool} from '@conciv/backend-app-api'
import {FileSystem} from '../../../index.js'
import {approvalDenied} from '../../../ai.js'
import {deletedSessionError} from '../../../turn.js'
import * as EventFeed from '../../event-feed.js'
import {
  cappedText,
  contractError,
  failureText,
  isCatalogError,
  pluginRpcError,
  PluginExperimentalBundleSchema,
  PluginExperimentalChunksSchema,
  safeStringify,
  type contract,
} from '@conciv/protocol'
import {widgetCaller} from '../../lib/cors.js'
import {engineMcpUrl} from '../../engine-login.js'
import {rowById} from '../../sessions/session-rows.js'
import {
  buildHarnessMenuEntry,
  buildHarnessMeta,
  sessionsRouter,
  streamHarnessMenu,
  switchSessionChoice,
} from './sessions.js'
import {relayEvents} from './relay-events.js'
import {makeEngineLevelGate} from '@internal/log/server'
import {tabsRouter} from './tabs.js'
import * as History from '../../../core/history/history.js'
import {credentialRouter} from './credential.js'
import {integrationRouter} from './integration.js'
import {logsRouter} from './logs.js'
import {runsRouter} from './runs.js'
import {readProject} from '../../lib/project.js'
import {
  admitOutsideCall,
  callerPage,
  headerNativeId,
  makeHubAdmission,
  makeToolCallOs,
  os,
  type EngineRpcContext,
  type RpcDeps,
} from './mount.js'
import type {SessionScope} from '../../runtime/scope-types.js'
import {rpcHeader, type RpcContext} from '@conciv/types/rpc-types'
import {callTrace, type CallEnd} from '../call-trace.js'
import {readHeldExit} from '../../runtime/outside-calls.js'
import {callPluginTool, pluginSignature, pluginSignatures} from '../../runtime/plugin-signatures.js'
import type {Caller} from '@conciv/protocol/schema/tool'
import {decidePermissionCard} from '../../runtime/permission-cards.js'
import type {SessionId, ChatCommand, ChatCommands} from '@conciv/types/chat-types'
import type {TtyServerControl} from '@conciv/types/terminal-types'
import {causeFrom, engineErrors, aiErrors} from '@conciv/errors'
import {Log} from '@internal/log'

function chatRouter(deps: RpcDeps): ContractedRouter<typeof contract.chat, EngineRpcContext> {
  return {
    events: os.chat.events.handler(
      handlerGen(function* ({input, signal}) {
        return yield* Effect.sync(() =>
          deps.runtime.forSession(input.sessionId).stream.events(signal ?? new AbortController().signal),
        )
      }),
    ),
    send: os.chat.send.handler(
      handlerGen(function* ({input, context, signal, lastEventId}) {
        const browserTabId = yield* callerPage(context)
        if (input.model !== undefined || input.effort !== undefined) {
          const outcome = yield* switchSessionChoice(deps.chat, input)
          if (outcome === 'deleted') return yield* Effect.fail(deletedSessionError(input.sessionId))
          if (outcome === 'unknownHarness') return yield* Effect.fail(engineErrors.UNKNOWN_HARNESS())
          if (outcome === 'unknown') return yield* Effect.fail(engineErrors.UNKNOWN_MODEL())
          if (outcome === 'unsupported') return yield* Effect.fail(engineErrors.UNSUPPORTED_EFFORT())
        }
        return yield* Effect.sync(() =>
          deps.chat.plane.send(
            {threadId: input.sessionId, runId: input.runId, messages: input.messages, lastEventId, browserTabId},
            signal,
          ),
        )
      }),
    ),
    join: os.chat.join.handler(
      handlerGen(function* ({input, signal, lastEventId}) {
        return yield* Effect.sync(() =>
          deps.chat.plane.join({runId: input.runId, lastEventId: lastEventId ?? input.lastEventId}, signal),
        )
      }),
    ),
    hydrate: os.chat.hydrate.handler(
      handlerGen(function* ({input}) {
        return yield* Effect.tryPromise({
          try: () =>
            deps.runtime.forSession(input.sessionId).history.hydrate({limit: input.limit, before: input.before}),
          catch: (cause: unknown) =>
            EvlogError.isEvlogError(cause) && cause.code
              ? cause
              : engineErrors.CHAT_HISTORY_FAILED({step: 'load chat history', ...causeFrom(cause)}),
        })
      }),
    ),
    stop: os.chat.stop.handler(
      handlerGen(function* ({input}) {
        yield* Effect.tryPromise({
          try: () => deps.runtime.forSession(input.sessionId).run.stop(input.runIds),
          catch: (cause: unknown) =>
            EvlogError.isEvlogError(cause) && cause.code
              ? cause
              : engineErrors.RUN_STOP_FAILED({step: 'stop chat runs', ...causeFrom(cause)}),
        })
        return {ok: true}
      }),
    ),
    permissionDecision: os.chat.permissionDecision.handler(
      handlerGen(function* ({input}) {
        const decided = yield* Effect.tryPromise({
          try: () =>
            decidePermissionCard(
              {
                answer: deps.answerPermission,
                cancelDead: (sessionId) => deps.chat.plane.cancelDeadAsks(sessionId),
              },
              input.sessionId,
              input,
            ),
          catch: (cause: unknown) =>
            EvlogError.isEvlogError(cause) && cause.code
              ? cause
              : engineErrors.PERMISSION_DECISION_FAILED(causeFrom(cause)),
        })
        if (!decided) return yield* Effect.fail(engineErrors.UNKNOWN_REQUEST())
        return {ok: true as const}
      }),
    ),
    uiReply: os.chat.uiReply.handler(
      handlerGen(function* ({input}) {
        const answered = yield* Effect.sync(() =>
          deps.chat.plane.answerUi(input.sessionId, input.toolCallId, input.value),
        )
        if (!answered) return yield* Effect.fail(engineErrors.UNKNOWN_REQUEST({message: 'no pending ui question'}))
        return {ok: true as const}
      }),
    ),
  }
}

type CommandSource = {
  harnessFor: (sessionId: SessionId) => Effect.Effect<HarnessAdapter, EvlogError>
  cwd: string
  agentToken: string
}

function commandSource(name: string): ChatCommand['source'] {
  if (name.startsWith('mcp__')) return 'mcp'
  if (name.includes(':')) return 'plugin'
  return 'harness'
}

const listCommands = Effect.fn('core.rpc.listCommands')(function* (
  deps: CommandSource,
  opts: {sessionId: SessionId; origin: string},
): Effect.fn.Return<ChatCommands, EvlogError> {
  const harness = yield* deps.harnessFor(opts.sessionId)
  const commands = harness.commands
  if (!commands) return {commands: []}
  const mcpUrl = harness.capabilities.mcp === 'http' ? engineMcpUrl(opts.origin, deps.agentToken) : undefined
  const list = yield* Effect.tryPromise({
    try: () => commands({cwd: deps.cwd, sessionId: opts.sessionId, mcpUrl}),
    catch: (cause: unknown) =>
      EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.COMMAND_LIST_FAILED(causeFrom(cause)),
  })
  return {
    commands: list.map((command) => ({
      name: command.name,
      description: command.description ?? '',
      ...(command.argumentHint ? {argumentHint: command.argumentHint} : {}),
      source: commandSource(command.name),
    })),
  }
})

const OUTPUT_CAPACITY = 1024

type PtyOutputItem = {type: 'output'; data: string} | {type: 'meta'; cursor: number} | TtyServerControl

type PtyOutputEvent = {item: PtyOutputItem; cursor: number | null}

type PtyOutputOptions<Failure> = {cursor?: number; capacity?: number; overflow: () => Failure}

export function ptyOutput<Failure>(
  session: TtySession,
  options: PtyOutputOptions<Failure>,
): Stream.Stream<PtyOutputEvent, Failure> {
  const subscribe = Effect.fn('core.pty.subscribe')(function* () {
    const queue = yield* Queue.dropping<PtyOutputEvent, Failure>(options.capacity ?? OUTPUT_CAPACITY)
    const offer = (event: PtyOutputEvent): void => {
      if (!Queue.offerUnsafe(queue, event)) Queue.failCauseUnsafe(queue, Cause.fail(options.overflow()))
    }
    const detach = session.attach(
      {
        data: (data, end) => offer({item: {type: 'output', data}, cursor: end}),
        control: (frame) => offer({item: frame, cursor: null}),
      },
      options.cursor,
    )
    const cursor = session.cursor()
    offer({item: {type: 'meta', cursor}, cursor})
    return {queue, detach}
  })
  return Stream.unwrap(
    Effect.acquireRelease(subscribe(), ({queue, detach}) =>
      Effect.sync(detach).pipe(Effect.andThen(Queue.shutdown(queue)), Effect.asVoid),
    ).pipe(Effect.map(({queue}) => Stream.fromQueue(queue))),
  )
}

type SessionContext = RpcContext & {session: SessionScope}

function registryCallError(error: unknown): unknown {
  if (error instanceof ORPCError || isCatalogError(engineErrors._prefix, error)) return error
  return engineErrors.HANDLER_ERROR({
    message: error instanceof Error ? error.message : String(error),
    ...causeFrom(error),
  })
}

function pluginToolError(name: string, cause: Cause.Cause<Tool.Error>): unknown {
  const defect = Cause.findDefect(cause)
  if (Result.isSuccess(defect) && Permission.isDeclined(defect.success)) {
    return engineErrors.APPROVAL_DENIED({message: approvalDenied(name).message})
  }
  const failure = Cause.findErrorOption(cause)
  if (Option.isNone(failure)) return registryCallError(Cause.squash(cause))
  const refused = failure.value.error
  if (Permission.isRefused(refused)) return engineErrors.APPROVAL_DENIED({message: failure.value.message})
  return registryCallError(failure.value)
}

function admittedPty(deps: RpcDeps, ptyId: string, origin: string | null) {
  const pty = deps.ptys.admitted(ptyId, origin)
  return pty === undefined ? Effect.fail(engineErrors.PTY_NOT_FOUND()) : Effect.succeed(pty)
}

function requireLiveSession(deps: RpcDeps, sessionId: SessionId): Effect.Effect<void, EvlogError> {
  return Effect.gen(function* () {
    const row = yield* rowById(deps.chat.rows, sessionId)
    if (row !== null && row.deletedAt === null) return
    return yield* Effect.fail(engineErrors.APPROVAL_DENIED({message: `session "${sessionId}" does not exist`}))
  })
}

function runPluginTool(
  deps: RpcDeps,
  call: {
    sessionId: SessionId
    name: string
    input: unknown
    callId: string
    widget: boolean
    caller: Caller
  },
) {
  return Effect.gen(function* () {
    if (!call.widget) yield* requireLiveSession(deps, call.sessionId)
    const result = yield* callPluginTool(call.sessionId, call.name, call.input, {
      id: call.callId,
      widget: call.widget,
      caller: call.caller,
    }).pipe(Effect.catchCause((cause) => Effect.fail(pluginToolError(call.name, cause))))
    return registryAnswer(result)
  })
}

function registryAnswer(result: Tool.NormalizedResult): unknown {
  if (!result.content.some((part) => part.type === 'file')) return result.output
  const [first, ...rest] = result.content
  return (first?.type === 'text' ? [...rest, first] : result.content).map(contentPart)
}

function contentPart(part: Tool.Content) {
  if (part.type === 'text') return {type: 'text', content: part.text}
  if (!part.mime.startsWith('image/')) return part
  const value = part.uri.slice(part.uri.indexOf(',') + 1)
  return {type: 'image', source: {type: 'data', value, mimeType: part.mime}}
}

function hubTraced<Value, Failure, Services>(
  deps: RpcDeps,
  context: SessionContext,
  call: {name: string; input: unknown; trace: ReturnType<typeof callTrace>},
  run: Effect.Effect<Value, Failure, Services>,
): Effect.Effect<Value, Failure | EvlogError, Services> {
  const {name, input, trace} = call
  if (trace.hub === null) return run
  return Effect.gen(function* () {
    const scope = context.session
    const mirrored = {
      threadId: scope.id,
      live: yield* Effect.tryPromise({
        try: () => scope.run.live(),
        catch: (cause: unknown) =>
          EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.RUN_LOOKUP_FAILED(causeFrom(cause)),
      }),
    }
    const mirror = trace.mirror(mirrored, {
      publish: scope.stream.publish,
      record: scope.run.record,
      driving: () => deps.code.driving(scope.id),
      runtime: deps.code.runtime,
    })
    const key = {sessionId: scope.id, callId: trace.callId, running: trace.running}
    const finish = (text: string, ended: CallEnd) =>
      Effect.tryPromise({
        try: () => {
          void mirror.publish(trace.result(mirrored, text, ended))
          return mirror.settle()
        },
        catch: (cause: unknown) =>
          EvlogError.isEvlogError(cause) && cause.code
            ? cause
            : engineErrors.CALL_MIRROR_FAILED({step: 'finish mirroring the call', ...causeFrom(cause)}),
      })
    const ending = (exit: Exit.Exit<Value, Failure | EvlogError>) => {
      if (Exit.isSuccess(exit)) return finish(cappedText(safeStringify(exit.value)), 'completed')
      if (Exit.hasInterrupts(exit)) return finish(aiErrors.TOOL_STOPPED({name}).message, 'aborted')
      return finish(failureText(Cause.squash(exit.cause)), 'failed')
    }
    return yield* Effect.uninterruptibleMask((restore) =>
      Effect.tryPromise({
        try: () => mirror.publish(trace.start(mirrored, name, input)),
        catch: (cause: unknown) =>
          EvlogError.isEvlogError(cause) && cause.code
            ? cause
            : engineErrors.CALL_MIRROR_FAILED({step: 'publish the call start', ...causeFrom(cause)}),
      }).pipe(
        Effect.andThen(restore(deps.code.outsideCalls.run(key, run))),
        Effect.onExit((held) => ending(readHeldExit(held))),
        Effect.flatMap((exit) => exit),
      ),
    )
  })
}

function eventStream(
  heartbeatIntervalMs: number | undefined,
  types: ReadonlyArray<string> | undefined,
  signal: AbortSignal | undefined,
  ids: Maker,
) {
  return Effect.gen(function* () {
    const feed = yield* EventFeed.Service
    const connected = {id: Event.Id.create(ids), type: 'server.connected', data: {}}
    const output = Stream.unwrap(
      feed.subscribe(types).pipe(Effect.map((live) => Stream.make(connected).pipe(Stream.concat(live)))),
    )
    const heartbeat = Stream.tick(heartbeatIntervalMs ?? 15_000).pipe(
      Stream.drop(1),
      Stream.map(() => ({id: Event.Id.create(ids), type: 'server.heartbeat', data: {}})),
    )
    const events = yield* Stream.toAsyncIterableEffect(output.pipe(Stream.merge(heartbeat, {haltStrategy: 'left'})))
    return relayEvents(events[Symbol.asyncIterator](), signal)
  })
}

const PtyResumeCursor = z.coerce.number().int().nonnegative()

const ESCAPE_KEY = String.fromCharCode(27)

function writeToPty(pty: TtySession, data: string): void {
  if (data === ESCAPE_KEY && pty.busy()) {
    pty.interrupt()
    return
  }
  pty.write(data)
}

async function* ptyEvents(events: AsyncIterable<PtyOutputEvent>) {
  for await (const event of events) {
    yield event.cursor === null ? event.item : withEventMeta(event.item, {id: String(event.cursor)})
  }
}

function locationResponse<Data, Failure, Services>(data: Effect.Effect<Data, Failure, Services>) {
  return Effect.gen(function* () {
    const location = yield* Location.Service
    return {location: {directory: location.directory}, data: yield* data}
  }).pipe(Effect.withSpan('core.rpc.locationResponse'))
}

function pluginExperimental(id: string) {
  return Effect.gen(function* () {
    const plugins = yield* Plugin.Service
    const bundle = yield* plugins.experimental(Plugin.Id.make(id))
    if (!bundle) return undefined
    return yield* locationResponse(Effect.succeed(PluginExperimentalBundleSchema.parse(bundle)))
  }).pipe(Effect.result)
}

function pluginExperimentalChunk(input: {id: string; file: string}) {
  return Effect.gen(function* () {
    const plugins = yield* Plugin.Service
    const chunks = yield* plugins.experimentalChunk(Plugin.Id.make(input.id), input.file)
    if (!chunks) return undefined
    return yield* locationResponse(Effect.succeed(PluginExperimentalChunksSchema.parse(chunks)))
  }).pipe(Effect.result)
}

function pluginCall(input: {rpcId: string; method: string; input?: unknown}) {
  return Plugin.awaitActivation.pipe(
    Effect.andThen(Rpc.Service.use((rpc) => rpc.call(input.rpcId, input.method, input.input))),
    Effect.mapError(pluginRpcError),
    Effect.catchDefect((defect) =>
      Log.error('rpc call failed', {rpc: input.rpcId, method: input.method, cause: defect}).pipe(
        Effect.andThen(Effect.fail(pluginRpcError({type: 'rpc.internal', message: 'RPC call failed'}))),
      ),
    ),
  )
}

function missingPluginOutcome<Success>(
  outcome: Result.Result<Success | undefined, {file: string}>,
  pluginId: string,
): Effect.Effect<Success, EvlogError> {
  if (Result.isFailure(outcome))
    return Effect.fail(engineErrors.PLUGIN_CHUNK_NOT_FOUND({pluginId, file: outcome.failure.file}))
  if (outcome.success !== undefined) return Effect.succeed(outcome.success)
  return Effect.fail(engineErrors.PLUGIN_NOT_FOUND({pluginId}))
}

export function makeRpcRouter(deps: RpcDeps): ContractedRouter<typeof contract, EngineRpcContext> {
  const chat = deps.chat
  const db = chat.db
  const toolCallOs = makeToolCallOs(deps)
  const engineOs = os.use(makeEngineLevelGate()).use(makeHubAdmission(deps))
  return engineOs.router({
    auth: deps.auth,
    sessions: sessionsRouter(deps),
    tabs: tabsRouter(),
    history: {
      read: os.history.read.handler(
        handlerGen(function* ({input}) {
          return yield* History.Service.use((history) => history.read(input))
        }),
      ),
      append: os.history.append.handler(
        handlerGen(function* ({input}) {
          return yield* History.Service.use((history) => history.append(input))
        }),
      ),
    },
    credential: credentialRouter(),
    integration: integrationRouter(),
    logs: logsRouter(),
    runs: runsRouter(db),
    chat: chatRouter(deps),
    settings: {
      all: os.settings.all.handler(
        handlerGen(function* ({input}) {
          const file = yield* deps.settings.file(input.scope, input.namespace)
          return yield* file.read
        }),
      ),
      set: os.settings.set.handler(
        handlerGen(function* ({input}) {
          const file = yield* deps.settings.file(input.scope, input.namespace)
          return yield* file.set(input.key, input.value)
        }),
      ),
      delete: os.settings.delete.handler(
        handlerGen(function* ({input}) {
          const file = yield* deps.settings.file(input.scope, input.namespace)
          return yield* file.delete(input.key)
        }),
      ),
      changes: os.settings.changes.handler(
        handlerGen(function* ({input, signal}) {
          const file = yield* deps.settings.file(input.scope, input.namespace)
          const snapshots = yield* Stream.toAsyncIterableEffect(file.changes)
          return relayEvents(snapshots[Symbol.asyncIterator](), signal)
        }),
      ),
    },
    drafts: {
      get: os.drafts.get.handler(
        handlerGen(function* ({input}) {
          const rows = yield* db.select().from(drafts).where(eq(drafts.sessionId, input.sessionId))
          return rows[0] ?? null
        }),
      ),
      set: os.drafts.set.handler(
        handlerGen(function* ({input}) {
          yield* db.insert(drafts).values(input).onConflictDoUpdate({target: drafts.sessionId, set: input})
          return {ok: true as const}
        }),
      ),
    },
    markers: {
      list: os.markers.list.handler(
        handlerGen(function* ({input}) {
          return yield* db
            .select()
            .from(markers)
            .where(eq(markers.sessionId, input.sessionId))
            .orderBy(asc(sql`rowid`))
        }),
      ),
    },
    registry: {
      catalog: os.registry.catalog.handler(
        handlerGen(function* () {
          return yield* pluginSignatures()
        }),
      ),
      invoke: toolCallOs.registry.invoke.handler(
        handlerGen(function* ({input, context, path}) {
          const assist = deps.assist(context.session.id).find((capability) => capability.name === input.name)
          const plugin = assist === undefined ? yield* pluginSignature(input.name) : undefined
          if (assist === undefined && plugin === undefined) return yield* Effect.fail(engineErrors.UNKNOWN_TOOL())
          const trace = callTrace((header) => rpcHeader(context, header), deps.code.ids)
          const widget = widgetCaller(context.callerOrigin, deps.allowedOrigins)
          const {browserTabId} = context
          const caller: Caller =
            trace.hub === null
              ? {
                  origin: widget || input.agentSession === context.session.id ? 'chat' : 'mcp',
                  client: null,
                  clientSession: null,
                  browserTabId,
                }
              : {origin: 'hub', client: trace.hub.client, clientSession: headerNativeId(context), browserTabId}
          const run =
            assist === undefined
              ? runPluginTool(deps, {
                  sessionId: context.session.id,
                  name: input.name,
                  input: input.input,
                  callId: trace.callId,
                  widget,
                  caller,
                })
              : Effect.tryPromise({try: () => assist.execute(input.input), catch: (error) => error})
          return yield* admitOutsideCall(deps, {
            context,
            session: context.session,
            procedure: path.join('.'),
            browserTabId,
          }).pipe(
            Effect.andThen(hubTraced(deps, context, {name: input.name, input: input.input, trace}, run)),
            Effect.catchCause((cause) => Effect.fail(registryCallError(Cause.squash(cause)))),
          )
        }),
      ),
    },
    skill: {
      list: os.skill.list.handler(
        handlerGen(function* () {
          return yield* locationResponse(Skill.Service.use((skill) => skill.list()))
        }),
      ),
    },
    agent: {
      list: os.agent.list.handler(
        handlerGen(function* () {
          return yield* locationResponse(Agent.Service.use((agent) => agent.list()))
        }),
      ),
    },
    fs: {
      find: os.fs.find.handler(
        handlerGen(function* ({input}) {
          return yield* locationResponse(FileSystem.Service.use((files) => files.find(input)))
        }),
      ),
    },
    plugin: {
      invoke: os.plugin.invoke.handler(
        handlerGen(function* ({input}) {
          return yield* pluginCall(input)
        }),
      ),
      list: os.plugin.list.handler(
        handlerGen(function* () {
          return yield* locationResponse(
            Plugin.awaitActivation.pipe(Effect.andThen(Plugin.Service.use((plugins) => plugins.list()))),
          )
        }),
      ),
      experimental: os.plugin.experimental.handler(
        handlerGen(function* ({input}) {
          return yield* missingPluginOutcome(yield* pluginExperimental(input.id), input.id)
        }),
      ),
      experimentalChunk: os.plugin.experimentalChunk.handler(
        handlerGen(function* ({input}) {
          return yield* missingPluginOutcome(yield* pluginExperimentalChunk(input), input.id)
        }),
      ),
    },
    experimental: {
      persistentPty: {
        create: os.experimental.persistentPty.create.handler(
          handlerGen(function* ({input, context}) {
            const created = yield* Effect.tryPromise({
              try: () => deps.ptys.create(input, context.callerOrigin),
              catch: (cause: unknown) =>
                EvlogError.isEvlogError(cause) && cause.code
                  ? cause
                  : engineErrors.TERMINAL_CREATE_FAILED(causeFrom(cause)),
            })
            if (created === null) return yield* Effect.fail(engineErrors.NO_TTY())
            return created
          }),
        ),
        remove: os.experimental.persistentPty.remove.handler(
          handlerGen(function* ({input}) {
            const pty = deps.ptys.find(input.ptyId)
            if (pty === undefined) return yield* Effect.fail(engineErrors.PTY_NOT_FOUND())
            if (pty.busy()) return yield* Effect.fail(engineErrors.BUSY())
            yield* Effect.sync(() => pty.kill())
            return {ok: true as const}
          }),
        ),
        output: os.experimental.persistentPty.output.handler(
          handlerGen(function* ({input, context, signal, lastEventId, procedure}) {
            const pty = yield* admittedPty(deps, input.ptyId, context.callerOrigin)
            const resumed = PtyResumeCursor.safeParse(lastEventId)
            const stream = ptyOutput(pty, {
              cursor: resumed.success ? resumed.data : input.cursor,
              overflow: () => contractError(engineErrors.SLOW_CONSUMER(), procedure['~orpc'].errorMap),
            })
            const events = yield* Stream.toAsyncIterableEffect(stream)
            return ptyEvents(relayEvents(events[Symbol.asyncIterator](), signal))
          }),
        ),
        write: os.experimental.persistentPty.write.handler(
          handlerGen(function* ({input, context}) {
            const pty = yield* admittedPty(deps, input.ptyId, context.callerOrigin)
            yield* Effect.sync(() => writeToPty(pty, input.data))
            return {ok: true as const}
          }),
        ),
        resize: os.experimental.persistentPty.resize.handler(
          handlerGen(function* ({input, context}) {
            const pty = yield* admittedPty(deps, input.ptyId, context.callerOrigin)
            yield* Effect.sync(() => pty.resize(input.cols, input.rows))
            return {ok: true as const}
          }),
        ),
        inject: os.experimental.persistentPty.inject.handler(
          handlerGen(function* ({input, context}) {
            const pty = yield* admittedPty(deps, input.ptyId, context.callerOrigin)
            yield* Effect.sync(() => pty.inject(input.text))
            return {ok: true as const}
          }),
        ),
      },
    },
    event: {
      subscribe: os.event.subscribe.handler(
        handlerGen(function* ({input, signal}) {
          return yield* eventStream(deps.eventHeartbeatIntervalMs, input?.types, signal, deps.code.ids)
        }),
      ),
    },
    meta: {
      models: os.meta.models.handler(
        handlerGen(function* ({input}) {
          const harness = yield* chat.harnessFor(input.sessionId)
          const {models, defaultModel, modelsFailed, login} = yield* buildHarnessMenuEntry(harness)
          return {models, defaultModel, modelsFailed, harness: buildHarnessMeta(harness), login}
        }),
      ),
      harnesses: os.meta.harnesses.handler(
        handlerGen(function* ({signal}) {
          const snapshots = yield* Stream.toAsyncIterableEffect(
            streamHarnessMenu(chat.harnesses).pipe(
              Stream.map((harnesses) => ({harnesses, defaultHarness: chat.defaultHarness.id})),
            ),
          )
          return relayEvents(snapshots[Symbol.asyncIterator](), signal ?? chat.signal)
        }),
      ),
      commands: os.meta.commands.handler(
        handlerGen(function* ({input, context}) {
          return yield* listCommands(chat, {sessionId: input.sessionId, origin: context.origin})
        }),
      ),
      tools: os.meta.tools.handler(
        handlerGen(function* ({input}) {
          return {
            tools: yield* Effect.tryPromise({
              try: () => deps.tools(input.sessionId),
              catch: (cause: unknown) =>
                EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.TOOL_LIST_FAILED(causeFrom(cause)),
            }),
          }
        }),
      ),
      project: os.meta.project.handler(
        handlerGen(function* () {
          return yield* readProject(deps.project)
        }),
      ),
      hubAgents: os.meta.hubAgents.handler(
        handlerGen(function* ({signal}) {
          return yield* Effect.sync(() => deps.hub.agents(signal))
        }),
      ),
      connectHub: os.meta.connectHub.handler(
        handlerGen(function* ({input}) {
          return yield* Effect.tryPromise({
            try: () => deps.hub.connect(input.harness),
            catch: (cause: unknown) =>
              EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.HUB_CONNECT_FAILED(causeFrom(cause)),
          })
        }),
      ),
      disconnectHub: os.meta.disconnectHub.handler(
        handlerGen(function* ({input}) {
          return yield* Effect.tryPromise({
            try: () => deps.hub.disconnect(input.harness),
            catch: (cause: unknown) =>
              EvlogError.isEvlogError(cause) && cause.code
                ? cause
                : engineErrors.HUB_DISCONNECT_FAILED(causeFrom(cause)),
          })
        }),
      ),
    },
  })
}
