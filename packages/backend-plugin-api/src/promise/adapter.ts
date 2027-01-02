import {EvlogError} from 'evlog'
import type {Scope} from 'effect'
import type {Info} from './tool.js'
import {Log} from '@internal/log/effect'
import type * as Plugin from './plugin.js'
import {define} from '../effect/plugin.js'
import {AssertInput} from '../permission.js'
import type {BundlerHooks} from './bundler.js'
import type {ConcivEvent} from '@conciv/client'
import * as Mcp from '@conciv/protocol/schema/mcp'
import * as Tool from '@conciv/protocol/schema/tool'
import type {RpcDomain, RpcHandlers} from './rpc.js'
import * as Agent from '@conciv/protocol/schema/agent'
import * as Model from '@conciv/protocol/schema/model'
import * as Skill from '@conciv/protocol/schema/skill'
import * as Event from '@conciv/protocol/schema/event'
import type * as Rpc from '@conciv/protocol/schema/rpc'
import * as Session from '@conciv/protocol/schema/session'
import * as Location from '@conciv/protocol/schema/location'
import {optional, PositiveInt} from '@conciv/protocol/schema'
import * as PluginSchema from '@conciv/protocol/schema/plugin'
import type {ToolFailures, ToolHooks} from '../effect/tool.js'
import * as Permission from '@conciv/protocol/schema/permission'
import type {SelectedEvent, SubscribeOptions} from '@conciv/client'
import * as SessionInbox from '@conciv/protocol/schema/session-inbox'
import * as EventManifest from '@conciv/protocol/schema/event-manifest'
import {catalogError, causeFrom, pluginHostErrors} from '@conciv/errors'
import {adaptIntegration, LocationQuery} from './integration-adapter.js'
import * as SessionMessage from '@conciv/protocol/schema/session-message'
import * as InstructionEntry from '@conciv/protocol/schema/instruction-entry'
import {Cause, Effect, Exit, FiberHandle, Option, Schema, Stream} from 'effect'
import {type RpcCallOptions, type RpcEventPayload, rpcMethod} from '@conciv/client'
import {
  contextUnitRuntime,
  eachInUnit,
  type LogSettings,
  promiseInUnit,
  unit,
  unitLog,
  type UnitRuntime,
} from '@internal/log/server'

type HostRegistration = {readonly dispose: Effect.Effect<void>}
type Registration = {readonly dispose: () => Promise<void>}
type PromiseContext = Plugin.Context
type HostRpc = Parameters<Parameters<typeof define>[0]['effect']>[0]['rpc']
type PluginUnits = UnitRuntime<Scope.Scope | LogSettings.Interface>
type StreamAdapter = <A, E>(stream: Stream.Stream<A, E>, options?: {readonly signal?: AbortSignal}) => AsyncIterable<A>

interface MethodSchemas {
  readonly input?: RuntimeSchema
  readonly output?: RuntimeSchema
}

const JsonInput = Schema.fromJsonString(Schema.Unknown)

const ModelListQuery = Schema.Struct({
  ...LocationQuery.fields,
  types: Schema.optional(Schema.ArrayEnsure(Model.Type)).annotate({
    description: 'Only list models of these types. Defaults to chat, the only type offered for sessions.',
  }),
})

const ModelListSchemas = {
  input: Schema.toType(ModelListQuery),
  output: Location.response(Schema.Array(Model.Info)),
}
const ModelDefaultSchemas = {
  input: Schema.toType(LocationQuery),
  output: Location.response(Schema.UndefinedOr(Model.Info)),
}
const PermissionListSchemas = {
  input: Schema.Struct({sessionId: Session.Id}),
  output: Schema.Array(Permission.Request),
}
const PermissionGetSchemas = {
  input: Schema.Struct({sessionId: Session.Id, requestId: Permission.Id}),
  output: Permission.Request,
}
const PermissionReplySchemas = {
  input: Schema.Struct({
    sessionId: Session.Id,
    requestId: Permission.Id,
    decision: Permission.Reply,
    message: Schema.String.pipe(Schema.optional),
  }),
}
const passingUnknownKeys = /* @__NO_SIDE_EFFECTS__ */ <Fields extends Schema.Struct.Fields>(fields: Fields) => ({
  input: Schema.StructWithRest(Schema.Struct(fields), [Schema.Record(Schema.String, Schema.Unknown)]),
})
const SessionCreateSchemas = passingUnknownKeys({id: Schema.optional(Session.Id)})
const SessionIdSchemas = passingUnknownKeys({sessionId: Session.Id})
const SessionListSchemas = passingUnknownKeys({
  limit: Schema.optional(PositiveInt),
  search: Schema.optional(Schema.String),
  archived: Schema.optional(Schema.Boolean),
})
const SessionSwitchAgentSchemas = passingUnknownKeys({sessionId: Session.Id, agent: Agent.Id})
const SessionSwitchModelSchemas = passingUnknownKeys({sessionId: Session.Id, model: Model.Ref})
const SessionCompactSchemas = passingUnknownKeys({sessionId: Session.Id, id: Schema.optional(SessionMessage.Id)})
const SessionSyntheticSchemas = {
  ...passingUnknownKeys({
    sessionID: Session.Id,
    id: Schema.optional(Schema.NullOr(SessionMessage.Id)),
    text: Schema.String,
    description: Schema.optional(Schema.NullOr(Schema.String)),
    metadata: Schema.optional(Schema.Record(Schema.String, Schema.Json)),
    delivery: Schema.optional(Schema.NullOr(SessionInbox.Delivery)),
    resume: Schema.optional(Schema.NullOr(Schema.Boolean)),
  }),
  output: SessionInbox.Synthetic,
}
const SessionInterruptSchemas = passingUnknownKeys({sessionId: Session.Id, resume: Schema.optional(Schema.Boolean)})
const InstructionEntryPutSchemas = passingUnknownKeys({
  sessionId: Session.Id,
  key: InstructionEntry.Key,
  value: Schema.Json,
})
const InstructionEntryRemoveSchemas = passingUnknownKeys({sessionId: Session.Id, key: InstructionEntry.Key})
const SessionUpdateSchemas = passingUnknownKeys({
  sessionId: Session.Id,
  title: Schema.optional(Schema.String),
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Json)),
  permissions: Schema.optional(Permission.Ruleset),
  archived: Schema.optional(Schema.Boolean),
})
const PluginListSchemas = {
  input: Schema.toType(LocationQuery),
  output: Location.response(Schema.Array(PluginSchema.Info)),
}
const McpListSchemas = {
  input: Schema.toType(LocationQuery),
  output: Location.response(Schema.Array(Mcp.Server)),
}
const SkillListSchemas = {
  input: Schema.toType(LocationQuery),
  output: Location.response(Schema.Array(Skill.Info)),
}
const RpcEvent = Schema.Struct({
  id: Event.Id,
  created: Schema.Finite,
  metadata: optional(Schema.Record(Schema.String, Schema.Unknown)),
  type: Schema.TemplateLiteral(['rpc.', Schema.String]),
  location: optional(Location.Ref),
  data: Schema.Record(Schema.String, Schema.Unknown),
})
const ServerEvent = Schema.Union([...EventManifest.ServerDefinitions, RpcEvent])

const ToolContextIds = Schema.Struct({
  agent: Agent.Id,
  messageId: Schema.UndefinedOr(SessionMessage.Id),
  id: Tool.CallId,
})

interface HostRpcCallContext {
  readonly error: (type: string, message: string, data?: unknown) => unknown
}

const Returned = Schema.Struct({type: Schema.String, data: Schema.optional(Schema.Unknown)})

const makeReturnedRpcError = (type: string, message: string, data?: unknown): EvlogError =>
  pluginHostErrors.RPC_ERROR_RETURNED({type, message, internal: {type, data}})

const readReturned = (error: unknown) =>
  EvlogError.isEvlogError(error) && error.code === pluginHostErrors.RPC_ERROR_RETURNED.code
    ? Schema.decodeUnknownOption(Returned)(error.internal).pipe(
        Option.map((returned) => ({...returned, message: error.message})),
      )
    : Option.none()

const makeStreams = Effect.fn('Plugin.Event.makeStreams')(function* (plugin: string) {
  const context = yield* Effect.context<Scope.Scope>()
  const subscriptions = new Set<() => Promise<IteratorResult<unknown>>>()
  yield* Effect.addFinalizer(() =>
    Effect.forEach(
      Array.from(subscriptions),
      (close) =>
        Effect.tryPromise({
          try: close,
          catch: (cause) =>
            catalogError(cause) ?? pluginHostErrors.SUBSCRIPTION_CLOSE_FAILED({plugin, ...causeFrom(cause)}),
        }).pipe(Effect.result),
      {concurrency: 'unbounded'},
    ).pipe(
      Effect.flatMap((results) => {
        const failures = results.flatMap((result) => (result._tag === 'Failure' ? [result.failure] : []))
        return failures.length === 0
          ? Effect.void
          : Log.error('Plugin event subscriptions could not close', {
              plugin,
              count: failures.length,
              cause: failures[0],
            })
      }),
    ),
  )

  return (<A, E>(stream: Stream.Stream<A, E>, options?: {readonly signal?: AbortSignal}): AsyncIterable<A> => ({
    [Symbol.asyncIterator]() {
      const iterator = Stream.toAsyncIterableWith(stream, context)[Symbol.asyncIterator]()
      const close = () => {
        subscriptions.delete(close)
        options?.signal?.removeEventListener('abort', abort)
        return iterator.return?.() ?? Promise.resolve({done: true as const, value: undefined})
      }
      const abort = () => {
        void close()
      }
      subscriptions.add(close)
      options?.signal?.addEventListener('abort', abort, {once: true})
      if (options?.signal?.aborted) abort()
      return {
        next: () =>
          iterator.next().then(
            (result) => (result.done ? close().then(() => result) : result),
            (error: unknown) => close().then(() => Promise.reject(error)),
          ),
        return: close,
      }
    },
  })) satisfies StreamAdapter
})

const inProcessServer = () => 'in-process'

const rpcFromEffect = Effect.fn('Plugin.Rpc.fromEffect')(function* (
  host: HostRpc,
  streams: StreamAdapter,
  units: PluginUnits,
) {
  const scope = yield* Effect.scope
  const run = <A, E>(
    effect: Effect.Effect<A, E, Scope.Scope | LogSettings.Interface>,
    options?: {signal?: AbortSignal},
  ) => units.runInCurrentUnit(effect, {signal: options?.signal})

  const client = (definition: Rpc.PortableDefinition) => {
    const local = host(definition)
    const subscribe = (
      name: string,
      options?: Pick<RpcCallOptions, 'signal'>,
    ): AsyncIterable<RpcEventPayload<Rpc.PortableDefinition>> => streams(local.events.subscribe(name), options)
    return Object.assign(
      Object.fromEntries(
        Object.keys(definition.methods).map((name) => [
          name,
          rpcMethod(inProcessServer, definition.id, name, (input, options) => {
            const method = local[name] as (input: unknown) => Effect.Effect<unknown, unknown>
            return run(method(input), {signal: options?.signal})
          }),
        ]),
      ),
      {
        events: {
          subscribe,
          on: (
            name: string,
            handler: (event: RpcEventPayload<Rpc.PortableDefinition>) => Promise<void> | void,
            options?: Pick<RpcCallOptions, 'signal'>,
          ) => {
            const controller = new AbortController()
            const signal = options?.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal
            void units.startOutsideUnits(
              eachInUnit(
                (event) => event.type,
                Stream.fromAsyncIterable(subscribe(name, {signal}), (error) => error),
                (event) =>
                  promiseInUnit(async () => handler(event)).pipe(
                    Effect.catchCause((cause) => Log.error('a plugin event handler failed', {event: name, cause})),
                  ),
              ).pipe(
                Effect.catchCause((cause) =>
                  Log.error('a plugin stopped receiving events', {event: name, cause}).pipe(unit('events')),
                ),
                Effect.forkIn(scope, {startImmediately: true}),
              ),
            )
            return () => controller.abort()
          },
        },
      },
    )
  }

  const register = (definition: Rpc.PortableDefinition, handlers: RpcHandlers<Rpc.PortableDefinition>) =>
    run(
      host.register(
        definition,
        Object.fromEntries(
          Object.entries(handlers).map(([name, handler]) => [
            name,
            (input: unknown, context: HostRpcCallContext) =>
              promiseInUnit(
                (signal) =>
                  Reflect.apply(handler, undefined, [
                    input,
                    {
                      signal,
                      error: (type: string, message: string, data?: unknown) =>
                        makeReturnedRpcError(type, message, data),
                    },
                  ]) as Promise<unknown>,
              ).pipe(
                Effect.mapError((error) => hostRpcError(context, error)),
                Effect.flatMap((result) =>
                  Option.isSome(readReturned(result))
                    ? Effect.fail(hostRpcError(context, result))
                    : Effect.succeed(result),
                ),
              ),
          ]),
        ) as never,
      ),
    ).then((registration) => ({
      dispose: () => run(registration.dispose),
      events: {emit: (...args: Rpc.EventInput<Rpc.PortableDefinition>) => run(registration.events.emit(...args))},
    }))

  return Object.assign(client, {register}) as RpcDomain
})

function hostRpcError(context: HostRpcCallContext, error: unknown) {
  const returned = readReturned(error)
  if (Option.isNone(returned)) return error
  return context.error(returned.value.type, returned.value.message, returned.value.data)
}

export function fromPromise(plugin: Plugin.Plugin) {
  return define({
    id: plugin.id,
    effect: (host) =>
      Effect.gen(function* () {
        const encodeEvent = Schema.encodeUnknownEffect(ServerEvent)
        const units = contextUnitRuntime(yield* Effect.context<Scope.Scope | LogSettings.Interface>())
        const streams = yield* makeStreams(plugin.id)

        const register = (effect: Effect.Effect<HostRegistration, never, Scope.Scope>): Promise<Registration> =>
          units.runInCurrentUnit(effect).then((registration) => ({
            dispose: () => units.runInCurrentUnit(registration.dispose),
          }))

        const run = <A, E>(effect: Effect.Effect<A, E>) => units.runInCurrentUnit(Effect.exit(effect)).then(settledExit)

        const promiseExecutor =
          (execute: Tool.Info['execute']): Info['execute'] =>
          (input, context) =>
            units
              .runInCurrentUnit(
                Schema.decodeUnknownEffect(ToolContextIds)(context).pipe(
                  Effect.flatMap((ids) =>
                    Effect.gen(function* () {
                      let rejected: EvlogError | undefined
                      const result = yield* Effect.exit(
                        execute(input, {
                          ...context,
                          ...ids,
                          progress: (update) =>
                            Effect.tryPromise({
                              try: () => context.progress(update),
                              catch: (cause) =>
                                catalogError(cause) ??
                                pluginHostErrors.TOOL_PROGRESS_FAILED({plugin: plugin.id, ...causeFrom(cause)}),
                            }).pipe(
                              Effect.catch((error) => {
                                rejected ??= error
                                return Effect.interrupt
                              }),
                            ),
                          permission: {
                            assert: (ask) =>
                              promiseInUnit(() => context.permission.assert(ask)).pipe(Effect.catch(rejectedTool)),
                          },
                          tab: {
                            get: (tabId) =>
                              promiseInUnit(() => context.tab.get(tabId)).pipe(Effect.catch(rejectedTool)),
                          },
                        }),
                      )
                      if (rejected) return yield* Effect.fail(rejected)
                      return yield* result
                    }),
                  ),
                  Effect.exit,
                ),
                {signal: context.signal},
              )
              .then(settledExit)

        const adaptMethod = <PromiseMethod>(
          schemas: MethodSchemas,
          method: (input: never) => Effect.Effect<unknown, unknown>,
        ) => {
          const decode = schemas.input === undefined ? Effect.succeed : Schema.decodeUnknownEffect(schemas.input)
          const encode = schemas.output === undefined ? Effect.succeed : Schema.encodeUnknownEffect(schemas.output)
          return ((input?: unknown) =>
            Effect.gen(function* () {
              const normalized = yield* Schema.encodeUnknownEffect(JsonInput)(input ?? {}).pipe(
                Effect.flatMap(Schema.decodeUnknownEffect(JsonInput)),
              )
              const decoded = yield* decode(normalized)
              const result = yield* method(decoded as never)
              return yield* encode(result)
            }).pipe(run)) as PromiseMethod
        }

        const transform =
          <Editor>(domain: {
            transform: (callback: (editor: Editor) => void) => Effect.Effect<HostRegistration, never, Scope.Scope>
          }) =>
          (callback: (editor: Editor) => void) =>
            register(
              domain.transform((editor) => {
                callback(editor)
              }),
            )

        const context2: PromiseContext = {
          app: host.app,
          location: host.location,
          options: host.options,
          agent: {
            transform: transform(host.agent),
          },
          bundler: {
            transform: (callback) =>
              register(
                host.bundler.transform((editor) =>
                  callback({
                    add: (hooks, options) =>
                      editor.add(adaptBundler(decodePromiseBundlerPart(hooks, plugin.id)), options),
                  }),
                ),
              ),
            config: () => run(host.bundler.config()),
            resolve: (spec, importer) => run(host.bundler.resolve(spec, importer)),
            urls: () => run(host.bundler.urls()),
          },
          event: {
            subscribe: <Type extends Exclude<ConcivEvent['type'], 'server.connected'>>(
              options?: SubscribeOptions<Type>,
            ) =>
              streams(
                host.event.subscribe({types: options?.types}).pipe(
                  Stream.mapEffect((event) => encodeEvent(event)),
                  Stream.map((event) => event as SelectedEvent<ConcivEvent, Type>),
                ),
                options,
              ),
            on: <Type extends Exclude<ConcivEvent['type'], 'server.connected'>>(
              types: ReadonlyArray<Type>,
              handle: (event: SelectedEvent<ConcivEvent, Type>) => Promise<void> | void,
            ) =>
              units.startOutsideUnits(
                host.event.on(types, (event) =>
                  encodeEvent(event).pipe(
                    Effect.flatMap((encoded) =>
                      promiseInUnit(async () => handle(encoded as SelectedEvent<ConcivEvent, Type>)),
                    ),
                  ),
                ),
              ),
          },
          ...adaptIntegration({host, run, register, adaptMethod}),
          experimental: {
            generate: undefined,
          },
          mcp: {
            list: adaptMethod(McpListSchemas, host.mcp.list),
            transform: transform(host.mcp),
            reload: () => run(host.mcp.reload()),
          },
          model: {
            list: adaptMethod(ModelListSchemas, host.model.list),
            default: adaptMethod(ModelDefaultSchemas, host.model.default),
            transform: undefined,
            reload: undefined,
          },
          permission: {
            hook: undefined,
            list: adaptMethod(PermissionListSchemas, host.permission.list),
            get: adaptMethod(PermissionGetSchemas, host.permission.get),
            reply: adaptMethod(PermissionReplySchemas, host.permission.reply),
            assert: (input) =>
              run(Schema.decodeUnknownEffect(AssertInput)(input).pipe(Effect.flatMap(host.permission.assert))),
          },
          plugin: {
            list: adaptMethod(PluginListSchemas, host.plugin.list),
          },
          rpc: yield* rpcFromEffect(host.rpc, streams, units),
          log: unitLog(units),
          logs: {
            query: (input) => run(host.logs.query(input)),
            attributes: (input) => run(host.logs.attributes(input)),
            tail: streams(host.logs.tail),
            level: streams(host.logs.level),
          },
          skill: {
            list: adaptMethod(SkillListSchemas, host.skill.list),
            transform: transform(host.skill),
            reload: () => run(host.skill.reload()),
          },
          storage: {
            get directory() {
              return host.storage.directory
            },
            get: (key) => run(host.storage.get(key)),
            set: (key, value) => run(host.storage.set(key, value)),
            remove: (key) => run(host.storage.remove(key)),
            scan: (options) => run(host.storage.scan(options)),
          },
          tool: {
            reload: () => run(host.tool.reload()),
            list: () =>
              run(host.tool.list()).then((tools) =>
                tools.map((tool) => ({...tool, ...promiseSchemas(tool), execute: promiseExecutor(tool.execute)})),
              ),
            transform: (callback) =>
              register(
                host.tool.transform((editor) =>
                  callback({
                    list: () =>
                      editor
                        .list()
                        .map((tool) => ({...tool, ...promiseSchemas(tool), execute: promiseExecutor(tool.execute)})),
                    get: (id) => {
                      const tool = editor.get(id)
                      return tool
                        ? {...tool, ...promiseSchemas(tool), execute: promiseExecutor(tool.execute)}
                        : undefined
                    },
                    namespace: editor.namespace,
                    add: (tool: Info) =>
                      editor.add({
                        ...tool,
                        execute: (input, context) => executePromiseTool(units, tool, input, context),
                      }),
                    update: (id, update) =>
                      editor.update(id, (tool) => {
                        const value: Info = {
                          ...tool,
                          ...promiseSchemas(tool),
                          execute: promiseExecutor(tool.execute),
                        }
                        update(value)
                        Object.assign(tool, value, {
                          output: value.output,
                          options: value.options,
                          execute: (input: Parameters<Info['execute']>[0], context: Tool.Context) =>
                            executePromiseTool(units, value, input, context),
                        })
                      }),
                    remove: editor.remove,
                  }),
                ),
              ),
            hook: (name, callback) =>
              register(host.tool.hook(name, (event) => toolHook[name](() => Promise.resolve(callback(event))))),
          },
          browserTabs: {
            list: () => run(host.browserTabs.list()),
            byId: (tabId) => run(host.browserTabs.byId(tabId)),
          },
          job: {
            start: ({run: work, cancel, ...input}) =>
              run(
                host.job.start({
                  ...input,
                  run: Effect.tryPromise({
                    try: work,
                    catch: (cause) =>
                      catalogError(cause) ?? pluginHostErrors.JOB_FAILED({plugin: plugin.id, ...causeFrom(cause)}),
                  }),
                  ...(cancel === undefined
                    ? {}
                    : {
                        cancel: Effect.tryPromise({
                          try: cancel,
                          catch: (cause) =>
                            catalogError(cause) ??
                            pluginHostErrors.JOB_CANCEL_FAILED({plugin: plugin.id, ...causeFrom(cause)}),
                        }),
                      }),
                }),
              ),
            get: (id) => run(host.job.get(id)),
            wait: (input) => run(host.job.wait(input)),
            block: (input) => run(host.job.block(input)),
            background: (id) => run(host.job.background(id)),
            cancel: (id) => run(host.job.cancel(id)),
            completeBackground: (notificationID) => run(host.job.completeBackground(notificationID)),
            deliver: ({notice, ...input}) =>
              run(
                host.job.deliver({
                  ...input,
                  notice: (info) =>
                    Effect.tryPromise({
                      try: () => notice(info),
                      catch: (cause) =>
                        catalogError(cause) ??
                        pluginHostErrors.JOB_NOTICE_FAILED({plugin: plugin.id, ...causeFrom(cause)}),
                    }),
                }),
              ),
          },
          session: {
            hook: (name, callback) =>
              register(
                host.session.hook(name, (event) =>
                  Effect.tryPromise({
                    try: async () => callback(event),
                    catch: (cause) =>
                      catalogError(cause) ??
                      pluginHostErrors.SESSION_HOOK_FAILED({plugin: plugin.id, ...causeFrom(cause)}),
                  }),
                ),
              ),
            list: adaptMethod(SessionListSchemas, host.session.list),
            create: adaptMethod(SessionCreateSchemas, host.session.create),
            get: adaptMethod(SessionIdSchemas, host.session.get),
            remove: adaptMethod(SessionIdSchemas, host.session.remove),
            switchAgent: adaptMethod(SessionSwitchAgentSchemas, host.session.switchAgent),
            switchModel: adaptMethod(SessionSwitchModelSchemas, host.session.switchModel),
            generate: undefined,
            command: undefined,
            compact: adaptMethod(SessionCompactSchemas, host.session.compact),
            synthetic: adaptMethod(SessionSyntheticSchemas, host.session.synthetic),
            interrupt: adaptMethod(SessionInterruptSchemas, host.session.interrupt),
            update: adaptMethod(SessionUpdateSchemas, host.session.update),
            wait: adaptMethod(SessionIdSchemas, host.session.wait),
            runs: {
              list: (input) => run(host.session.runs.list(input)),
            },
            instructions: {
              entry: {
                list: adaptMethod(SessionIdSchemas, host.session.instructions.entry.list),
                put: adaptMethod(InstructionEntryPutSchemas, host.session.instructions.entry.put),
                remove: adaptMethod(InstructionEntryRemoveSchemas, host.session.instructions.entry.remove),
              },
            },
          },
          servers: host.servers,
        }

        yield* Effect.acquireRelease(
          Effect.tryPromise({
            try: async () => plugin.setup(context2),
            catch: (cause) =>
              catalogError(cause) ?? pluginHostErrors.SETUP_FAILED({plugin: plugin.id, ...causeFrom(cause)}),
          }),
          (cleanup) =>
            typeof cleanup === 'function'
              ? Effect.tryPromise({
                  try: async () => cleanup(),
                  catch: (cause) =>
                    catalogError(cause) ?? pluginHostErrors.CLEANUP_FAILED({plugin: plugin.id, ...causeFrom(cause)}),
                }).pipe(Effect.catch((cause) => Log.error('A plugin failed to clean up', {plugin: plugin.id, cause})))
              : Effect.void,
        )
      }),
  })
}

const promiseHook = <Hook>() =>
  Schema.optional(Schema.declare<Hook>((input): input is Hook => typeof input === 'function'))

const PromiseBundlerPart = Schema.Struct({
  transform: promiseHook<NonNullable<BundlerHooks['transform']>>(),
  resolveId: promiseHook<NonNullable<BundlerHooks['resolveId']>>(),
  load: promiseHook<NonNullable<BundlerHooks['load']>>(),
})

function decodePromiseBundlerPart(hooks: unknown, plugin: string): typeof PromiseBundlerPart.Type {
  return Option.getOrThrowWith(Schema.decodeUnknownOption(PromiseBundlerPart)(hooks), () =>
    pluginHostErrors.BUNDLER_HOOKS_INVALID({plugin}),
  )
}

const adaptBundler = ({transform, resolveId, load}: BundlerHooks) => ({
  ...(transform === undefined
    ? {}
    : {transform: (code: string, id: string) => promiseInUnit(async () => transform(code, id))}),
  ...(resolveId === undefined
    ? {}
    : {resolveId: (id: string, importer: string | undefined) => promiseInUnit(async () => resolveId(id, importer))}),
  ...(load === undefined ? {} : {load: (id: string) => promiseInUnit(async () => load(id))}),
})

type RuntimeSchema = Schema.Codec<unknown, unknown>

const standardSchema = (schema: Tool.ValueSchema): Tool.ValueSchema =>
  Schema.isSchema(schema) ? Schema.toStandardSchemaV1(schema) : schema

const promiseSchemas = (tool: Tool.Info) => ({
  input: standardSchema(tool.input),
  output: tool.output === undefined ? undefined : standardSchema(tool.output),
})

function settledExit<A, E>(exit: Exit.Exit<A, E>): A {
  if (Exit.isSuccess(exit)) return exit.value
  if (Cause.hasInterruptsOnly(exit.cause)) throw pluginHostErrors.CALL_STOPPED(causeFrom(exit.cause))
  throw Cause.squash(exit.cause)
}

const isInterruption = (error: unknown) =>
  (EvlogError.isEvlogError(error) && error.code === pluginHostErrors.CALL_STOPPED.code) ||
  (error instanceof globalThis.Error && Cause.isCause(error.cause) && Cause.hasInterruptsOnly(error.cause))

const toolError = (error: unknown) =>
  error instanceof globalThis.Error && Schema.is(Tool.Error)(error)
    ? error
    : Tool.makeError({message: error instanceof globalThis.Error ? error.message : String(error), error})

const toolHook: {
  readonly [Name in keyof ToolHooks]: (run: () => Promise<void>) => Effect.Effect<void, ToolFailures[Name]>
} = {
  'execute.before': (run) => promiseInUnit(run).pipe(Effect.mapError(toolError)),
  'execute.after': (run) =>
    promiseInUnit(run).pipe(
      Effect.catch((cause) =>
        Log.error('A plugin failed after executing a tool.', {
          cause: catalogError(cause) ?? pluginHostErrors.TOOL_AFTER_FAILED(causeFrom(cause)),
        }),
      ),
    ),
}

const rejectedTool = (error: unknown) => (isInterruption(error) ? Effect.interrupt : Effect.fail(toolError(error)))

const executePromiseTool = (units: PluginUnits, tool: Info, input: unknown, context: Tool.Context) =>
  Effect.gen(function* () {
    const {cancel, ...rest} = context
    const runCancel = yield* FiberHandle.makeRuntime<never>()
    return yield* promiseInUnit((interrupted) => {
      const stopped = new AbortController()
      const signal = AbortSignal.any([interrupted, stopped.signal])
      return Promise.resolve(
        tool.execute(input, {
          ...rest,
          get signal() {
            if (cancel)
              runCancel(
                Effect.andThen(
                  cancel,
                  Effect.sync(() => stopped.abort()),
                ),
                {onlyIfMissing: true},
              )
            return signal
          },
          progress: (update) => units.runInCurrentUnit(context.progress(update), {signal: interrupted}),
          permission: {
            assert: (ask) =>
              units
                .runInCurrentUnit(
                  Schema.decodeUnknownEffect(Permission.Ask)(ask).pipe(
                    Effect.flatMap(context.permission.assert),
                    Effect.exit,
                  ),
                  {signal: interrupted},
                )
                .then(settledExit),
          },
          tab: {
            get: (tabId) =>
              units.runInCurrentUnit(Effect.exit(context.tab.get(tabId)), {signal: interrupted}).then(settledExit),
          },
        }),
      )
    }).pipe(Effect.catch(rejectedTool))
  }).pipe(Effect.scoped)
