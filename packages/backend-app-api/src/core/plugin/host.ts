import * as KV from '../kv.js'
import * as App from '../app.js'
import * as Bus from '../bus.js'
import * as Mcp from '../mcp.js'
import * as Tab from '../tab.js'
import * as Job from '../job.js'
import * as Rpc from '../rpc.js'
import {Log} from '@internal/log'
import * as Tool from '../tool.js'
import * as Agent from '../agent.js'
import * as Model from '../model.js'
import * as Skill from '../skill.js'
import * as Session from '../session.js'
import {deliver} from '../job/deliver.js'
import * as PluginHooks from './hooks.js'
import type * as State from '../state.js'
import * as Location from '../location.js'
import type {Servers} from '@conciv/client'
import type {Interface} from '../plugin.js'
import {FSUtil} from '../../util/fs-util.js'
import type {DeepMutable} from '../schema.js'
import * as Permission from '../permission.js'
import * as Global from '../../util/global.js'
import * as Integration from '../integration.js'
import type {BundlerRegistry} from './service.js'
import * as Event from '@conciv/protocol/schema/event'
import {Plugin} from '@conciv/backend-plugin-api/effect'
import * as McpSchema from '@conciv/protocol/schema/mcp'
import * as Bundler from '@conciv/protocol/schema/bundler'
import * as Identifier from '@conciv/protocol/schema/identifier'
import * as Credential from '@conciv/protocol/schema/credential'
import {eachInUnit, LogSettings, unit} from '@internal/log/server'
import * as InstructionEntry from '../session/instruction-entry.js'
import {Context, Effect, Option, Path, Schema, Stream} from 'effect'
import * as EventManifest from '@conciv/protocol/schema/event-manifest'
import * as SessionMessage from '@conciv/protocol/schema/session-message'
import type {BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'
import {causeFrom, engineErrors, permissionErrors, pluginHostErrors, toolErrors} from '@conciv/errors'
import type {IntegrationMethodRegistration, LogsDomain} from '@conciv/backend-plugin-api/effect/plugin'

const mutable = <T>(value: T) => value as DeepMutable<T>
type RpcEvent = Event.Payload & {
  readonly type: `rpc.${string}`
  readonly location: Location.Ref
  readonly data: Readonly<Record<string, unknown>>
}
const isRpcType = (type: string): type is RpcEvent['type'] => type.startsWith('rpc.')
const isRpcEvent = (event: Event.Payload): event is RpcEvent => isRpcType(event.type)
const isPublicEvent = (event: Event.Payload): event is EventManifest.ServerEvent | RpcEvent =>
  EventManifest.isServer(event) || isRpcEvent(event)

const hook = <Hook>() => Schema.optional(Schema.declare<Hook>((input): input is Hook => typeof input === 'function'))
const BundlerPart = Schema.Struct({
  transform: hook<NonNullable<BundlerHooks['transform']>>(),
  resolveId: hook<NonNullable<BundlerHooks['resolveId']>>(),
  load: hook<NonNullable<BundlerHooks['load']>>(),
})

function serverName(name: unknown, plugin: string): string {
  return Option.getOrThrowWith(Schema.decodeUnknownOption(McpSchema.Name)(name), () =>
    pluginHostErrors.MCP_SERVER_NAME_INVALID({plugin}),
  )
}

function declaredServer(editor: Mcp.Editor, name: string, config: unknown, plugin: string): Mcp.ServerConfig {
  if (name === Mcp.RESERVED_NAME) throw pluginHostErrors.MCP_SERVER_RESERVED({plugin, server: name})
  if (editor.get(name)) throw pluginHostErrors.MCP_SERVER_DUPLICATE({plugin, server: name})
  return Option.getOrThrowWith(Schema.decodeUnknownOption(McpSchema.ServerConfig)(config), () =>
    pluginHostErrors.MCP_SERVER_INVALID({plugin, server: name}),
  )
}

function decodeBundlerPart(part: unknown, plugin: string): typeof BundlerPart.Type {
  return Option.getOrThrowWith(Schema.decodeUnknownOption(BundlerPart)(part), () =>
    pluginHostErrors.BUNDLER_HOOKS_INVALID({plugin}),
  )
}

const decodeBundlerOptions = Schema.decodeUnknownSync(
  Schema.Struct({enforce: Schema.optional(Schema.Literals(['pre', 'post']))}),
)

export function bundlerTransform(
  register: State.Transform<BundlerRegistry>,
  plugin: string,
): Plugin.Context['bundler']['transform'] {
  return (callback) =>
    register((editor) =>
      callback({
        add: (part, options = {}) => {
          const {enforce} = decodeBundlerOptions(options)
          editor.add({
            plugin,
            hooks: decodeBundlerPart(part, plugin),
            order: enforce === 'pre' ? -1 : enforce === 'post' ? 1 : 0,
          })
        },
      }),
    )
}

export const ServersSource = Context.Service<Servers>('@conciv/ServersSource')
export const BundlerSource = Context.Service<Bundler.BundlerBridge | undefined>('@conciv/BundlerSource')
export const EditorSource =
  Context.Service<(file: string, line?: number, column?: number) => void>('@conciv/EditorSource')
export const LogsSource = Context.Service<LogsDomain>('@conciv/LogsSource')

export const readBundler = <A>(
  bundler: Bundler.BundlerBridge | undefined,
  action: string,
  read: (current: Bundler.BundlerBridge) => A | Promise<A>,
): Effect.Effect<A, ReturnType<typeof toolErrors.BUNDLER_UNAVAILABLE> | ReturnType<typeof toolErrors.BUNDLER_FAILED>> =>
  bundler === undefined
    ? Effect.fail(toolErrors.BUNDLER_UNAVAILABLE())
    : Effect.tryPromise({
        try: async () => read(bundler),
        catch: (error) => toolErrors.BUNDLER_FAILED({action, ...causeFrom(error)}),
      })

export const make = Effect.fn('PluginHost.make')(function* (
  plugin: Pick<Interface, 'list'> & {readonly bundler: State.Transform<BundlerRegistry>},
  pluginId: string,
) {
  yield* Effect.annotateCurrentSpan({plugin: pluginId})
  const app = yield* App.Service
  const agents = yield* Agent.Service
  const mcp = yield* Mcp.Service
  const models = yield* Model.Service
  const bus = yield* Bus.Service
  const ids = yield* Identifier.Service
  const kv = yield* KV.Service
  const location = yield* Location.Service
  const rpc = yield* Rpc.Service
  const skill = yield* Skill.Service
  const logSettings = yield* LogSettings.Service
  const tools = yield* Tool.Service
  const permission = yield* Permission.Service
  const hooks = yield* PluginHooks.Service
  const sessions = yield* Session.Service
  const browserTabs = yield* Tab.Service
  const jobs = yield* Job.Service
  const instructionEntries = yield* InstructionEntry.Service
  const integration = yield* Integration.Service
  const servers = yield* ServersSource
  const bundler = yield* BundlerSource
  const logs = yield* LogsSource
  const global = yield* Global.Service
  const fs = yield* FSUtil.Service
  const path = yield* Path.Path
  const storageDirectory = path.join(global.state, 'plugin-storage', encodePluginId(pluginId))
  yield* fs.ensureDir(storageDirectory)
  const locationInfo = (current: Location.Interface = location) =>
    Location.Info.make({
      directory: current.directory,
      workspaceId: current.workspaceId,
      project: current.project,
    })
  const response = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(Effect.map((data) => ({location: locationInfo(), data})))

  const subscribe = ((input?: {readonly types?: ReadonlyArray<string>}) => {
    const status = Stream.sync((): Event.Payload<typeof Bundler.Event.Status> => ({
      id: Event.Id.create(ids),
      created: Date.now(),
      type: Bundler.Event.Status.type,
      data: {status: bundler === undefined ? 'disconnected' : 'connected'},
    }))
    if (!input?.types?.length) return Stream.concat(status, bus.subscribe().pipe(Stream.filter(isPublicEvent)))
    const unknown = new Array<string>()
    const [first, ...rest] = input.types.flatMap((type) => {
      if (isRpcType(type)) return [Rpc.eventDefinition(type)]
      const definition = EventManifest.Server.get(type)
      if (!definition) unknown.push(type)
      return definition ? [definition] : []
    })
    const live = first ? bus.subscribe([first, ...rest]) : Stream.never
    const events = input.types.includes(Bundler.Event.Status.type) ? Stream.concat(status, live) : live
    if (unknown.length === 0) return events
    return Stream.unwrap(Log.error('ignoring unknown event types', {pluginId, types: unknown}).pipe(Effect.as(events)))
  }) as Plugin.Context['event']['subscribe']

  const sessionPermission = (input: Parameters<Plugin.Context['permission']['get']>[0]) =>
    permission
      .get(input.requestId)
      .pipe(
        Effect.flatMap((request) =>
          request?.sessionId === input.sessionId
            ? Effect.succeed(request)
            : Effect.fail(permissionErrors.REQUEST_NOT_FOUND({requestId: input.requestId})),
        ),
      )

  const context: Plugin.Context = {
    app,
    location: locationInfo(),
    options: {},
    rpc: Object.assign(<D extends Rpc.Definition>(definition: D) => rpc.client(definition), {
      register: rpc.register(pluginId),
    }),
    agent: {
      transform: (callback) =>
        agents.transform((editor) => {
          callback({
            list: editor.list,
            get: (id) => editor.get(Agent.Id.make(id)),
            default: (id) => editor.default(id === undefined ? undefined : Agent.Id.make(id)),
            update: (id, update) => editor.update(Agent.Id.make(id), update),
            remove: (id) => editor.remove(Agent.Id.make(id)),
          })
        }),
    },
    bundler: {
      transform: bundlerTransform(plugin.bundler, pluginId),
      config: () => readBundler(bundler, 'Unable to read the dev server config', (current) => current.config()),
      resolve: (spec, importer) =>
        readBundler(bundler, `Unable to resolve ${spec}`, (current) => current.resolve(spec, importer)),
      urls: () => readBundler(bundler, 'Unable to read the dev server addresses', (current) => current.urls()),
    },
    credential: {
      activate: (input) => integration.connection.activate(Credential.Id.make(input.credentialId)),
    },
    integration: {
      list: () => response(integration.list()),
      get: Effect.fn(function* (input) {
        const item = yield* integration.get(Integration.Id.make(input.integrationId))
        if (!item)
          return yield* Effect.fail(
            engineErrors.INTEGRATION_NOT_FOUND({message: `Integration not found: ${input.integrationId}`}),
          )
        return yield* response(Effect.succeed(item))
      }),
      connect: {
        key: (input) =>
          integration.connection.key({
            integrationId: Integration.Id.make(input.integrationId),
            key: input.key,
            answer: input.answer,
            label: input.label,
          }),
        external: (input) =>
          integration.connection.external({
            integrationId: Integration.Id.make(input.integrationId),
            methodId: Integration.MethodId.make(input.methodId),
            answer: input.answer,
            label: input.label,
          }),
      },
      oauth: {
        connect: (input) =>
          response(
            integration.oauth.connect({
              integrationId: Integration.Id.make(input.integrationId),
              methodId: Integration.MethodId.make(input.methodId),
              answer: input.answer,
              label: input.label,
            }),
          ),
        status: (input) => response(integration.oauth.status(attemptInput(input))),
        complete: (input) => integration.oauth.complete({...attemptInput(input), code: input.code}),
        cancel: (input) => integration.oauth.cancel(attemptInput(input)),
      },
      command: {
        connect: (input) =>
          response(
            integration.command.connect({
              integrationId: Integration.Id.make(input.integrationId),
              methodId: Integration.MethodId.make(input.methodId),
              label: input.label,
            }),
          ),
        status: (input) => response(integration.command.status(attemptInput(input))),
        cancel: (input) => integration.command.cancel(attemptInput(input)),
      },
      reload: integration.reload,
      connection: {
        active: (id) => integration.connection.active(Integration.Id.make(id)),
        resolve: (connection) => integration.connection.resolve(connection),
        status: (input) =>
          integration.connection.status({
            integrationId: Integration.Id.make(input.integrationId),
            connection: input.connection,
            status: input.status,
          }),
      },
      transform: (callback) =>
        integration.transform((editor) => {
          callback({
            list: editor.list,
            get: (id) => editor.get(Integration.Id.make(id)),
            update: (id, update) => editor.update(Integration.Id.make(id), update),
            remove: (id) => editor.remove(Integration.Id.make(id)),
            method: {
              list: (id) => editor.method.list(Integration.Id.make(id)),
              update: (input) => editor.method.update(methodImplementation(input)),
              remove: (id, method) =>
                editor.method.remove(Integration.Id.make(id), Schema.decodeUnknownSync(Integration.Method)(method)),
            },
          })
        }),
    },
    mcp: {
      list: () => response(mcp.list()),
      transform: (callback) =>
        mcp.transform((editor) => {
          callback({
            list: editor.list,
            get: (name) => editor.get(serverName(name, pluginId)),
            set: (name, config) => {
              const server = serverName(name, pluginId)
              editor.set(server, declaredServer(editor, server, config, pluginId), pluginId)
            },
            update: (name, update) => editor.update(serverName(name, pluginId), update, pluginId),
            remove: (name) => editor.remove(serverName(name, pluginId)),
          })
        }),
      reload: mcp.reload,
    },
    model: {
      list: (input) => response(models.available(input?.types)),
      default: () => response(models.default()),
    },
    event: {
      subscribe,
      on: (types, handle) =>
        eachInUnit(
          (event) => event.type,
          subscribe({types}),
          (event) =>
            handle(event).pipe(
              Effect.catchCause((cause) => Log.error('a plugin event handler failed', {pluginId, cause})),
            ),
        ).pipe(
          Effect.catchCause((cause) =>
            Log.error('a plugin stopped receiving events', {pluginId, types, cause}).pipe(unit('events')),
          ),
          Effect.provideService(LogSettings.Service, logSettings),
          Effect.forkScoped({startImmediately: true}),
          Effect.asVoid,
        ),
    },
    experimental: {
      generate: undefined,
    },
    permission: {
      hook: (name, callback) => hooks.register('permission', name, callback),
      list: (input) => permission.forSession(input.sessionId),
      get: sessionPermission,
      reply: (input) =>
        sessionPermission(input).pipe(
          Effect.andThen(() =>
            permission.reply({requestId: input.requestId, reply: input.decision, message: input.message}),
          ),
        ),
      assert: (input) =>
        permission.assert(input).pipe(Effect.mapError((error) => Tool.makeError({message: error.message, error}))),
    },
    plugin: {
      list: () => response(plugin.list()),
    },
    skill: {
      list: () => response(skill.list()),
      reload: skill.reload,
      transform: (callback) =>
        skill.transform((editor) => {
          callback({
            list: () => mutable(editor.list()),
            get: editor.get,
            add: (value) => editor.add(Schema.decodeUnknownSync(Skill.Info)(value)),
            update: editor.update,
            remove: editor.remove,
          })
        }),
    },
    storage: storage(kv, pluginId, storageDirectory),
    logs,
    tool: {
      transform: (callback) =>
        tools.transform((editor) => {
          callback({...editor, add: (tool) => editor.add(tool, pluginId)})
        }),
      reload: tools.reload,
      list: tools.list,
      hook: (name, callback) => hooks.register('tool', name, callback),
    },
    browserTabs: {
      list: browserTabs.list,
      byId: browserTabs.byId,
    },
    job: {
      start: jobs.start,
      get: jobs.get,
      wait: jobs.wait,
      block: jobs.block,
      background: jobs.background,
      cancel: jobs.cancel,
      completeBackground: (notificationID) =>
        Schema.decodeUnknownEffect(SessionMessage.Id)(notificationID).pipe(
          Effect.flatMap(jobs.completeBackground),
          Effect.catchTag('SchemaError', () => Effect.void),
        ),
      deliver: (input) =>
        deliver(input.id, input.sessionID, input.notice).pipe(
          Effect.provideService(Job.Service, jobs),
          Effect.provideService(Session.Service, sessions),
          Effect.catchCause((cause) => Log.error('a job could not reach its session', {jobId: input.id, cause})),
          unit('job.deliver', {fields: {jobId: input.id}}),
          Effect.provideService(LogSettings.Service, logSettings),
        ),
    },
    session: {
      hook: (name, callback) => hooks.register('session', name, callback),
      list: sessions.list,
      create: (input) =>
        sessions.create({
          id: input?.id,
          title: input?.title,
          agent: input?.agent,
          model: input?.model,
          metadata: input?.metadata,
          permissions: input?.permissions,
          ...(input?.parentId === undefined
            ? {
                location: Location.Ref.make({directory: location.directory, workspaceId: location.workspaceId}),
              }
            : {parentId: input.parentId}),
        }),
      get: (input) => sessions.get(input.sessionId),
      remove: (input) => sessions.remove(input.sessionId),
      switchAgent: sessions.switchAgent,
      switchModel: sessions.switchModel,
      generate: undefined,
      command: undefined,
      compact: sessions.compact,
      update: Effect.fn(function* (input) {
        yield* sessions.get(input.sessionId)
        if (input.title !== undefined) yield* sessions.rename({sessionId: input.sessionId, title: input.title})
        if (input.metadata !== undefined)
          yield* sessions.setMetadata({sessionId: input.sessionId, metadata: input.metadata})
        if (input.permissions !== undefined)
          yield* sessions.setPermissions({sessionId: input.sessionId, permissions: input.permissions})
      }),
      synthetic: Effect.fn(function* (input) {
        const id =
          input.id === undefined || input.id === null
            ? undefined
            : yield* Schema.decodeUnknownEffect(SessionMessage.Id)(input.id)
        return yield* sessions.synthetic({
          sessionID: input.sessionID,
          id,
          text: input.text,
          description: input.description ?? undefined,
          metadata: input.metadata,
          delivery: input.delivery ?? undefined,
          resume: input.resume ?? undefined,
        })
      }),
      interrupt: (input) =>
        sessions.interrupt(input.sessionId, {resume: input.resume}).pipe(Effect.map((interrupted) => ({interrupted}))),
      wait: (input) => sessions.wait(input.sessionId),
      runs: sessions.runs,
      instructions: {
        entry: {
          list: Effect.fn(function* (input) {
            yield* sessions.get(input.sessionId)
            return yield* instructionEntries.list(input.sessionId)
          }),
          put: Effect.fn(function* (input) {
            const key = yield* Schema.decodeUnknownEffect(InstructionEntry.Key)(input.key)
            yield* sessions.get(input.sessionId)
            yield* instructionEntries.put({...input, key})
          }),
          remove: Effect.fn(function* (input) {
            const key = yield* Schema.decodeUnknownEffect(InstructionEntry.Key)(input.key)
            yield* sessions.get(input.sessionId)
            yield* instructionEntries.remove({...input, key})
          }),
        },
      },
    },
    servers,
  }
  return context
})

function attemptInput(input: {readonly integrationId: string; readonly attemptId: string}) {
  return {
    integrationId: Integration.Id.make(input.integrationId),
    attemptId: Integration.AttemptId.make(input.attemptId),
  }
}

function methodImplementation(input: IntegrationMethodRegistration): Integration.Implementation {
  const integrationId = Integration.Id.make(input.integrationId)
  if ('authorize' in input) {
    const refresh = input.refresh
    return {
      integrationId,
      method: {...input.method, id: Integration.MethodId.make(input.method.id)},
      authorize: (answer) =>
        input.authorize(answer).pipe(
          Effect.map((authorization): Integration.OAuthAuthorization => {
            if (authorization.mode === 'auto') {
              return {...authorization, callback: authorization.callback.pipe(Effect.map(credential))}
            }
            return {
              ...authorization,
              callback: (code: string) => authorization.callback(code).pipe(Effect.map(credential)),
            }
          }),
        ),
      ...(refresh ? {refresh: (value: Credential.OAuth) => refresh(value).pipe(Effect.map(credential))} : {}),
      ...(input.label ? {label: input.label} : {}),
    }
  }
  if (input.method.type === 'env') return {integrationId, method: input.method}
  if (input.method.type === 'key') return {integrationId, method: input.method}
  if (input.method.type === 'command')
    return {integrationId, method: {...input.method, id: Integration.MethodId.make(input.method.id)}}
  return {integrationId, method: {...input.method, id: Integration.MethodId.make(input.method.id)}}
}

function credential(value: Credential.OAuth) {
  return Credential.OAuth.make({...value, methodId: Integration.MethodId.make(value.methodId)})
}

function encodePluginId(pluginId: string) {
  return pluginId
    .split('')
    .map((value) => value.charCodeAt(0).toString(16).padStart(4, '0'))
    .join('')
}

export function storage(kv: KV.Interface, pluginId: string, directory: string): Plugin.Context['storage'] {
  const namespace = `plugin:${encodePluginId(pluginId)}:`
  return {
    directory,
    get: (key) => kv.get(namespace + key),
    set: (key, value) => kv.set(namespace + key, value),
    remove: (key) => kv.remove(namespace + key),
    scan: (options) =>
      kv
        .scan({
          prefix: namespace + options.prefix,
          after: options.after === undefined ? undefined : namespace + options.after,
          limit: options.limit,
        })
        .pipe(
          Effect.map((result) => {
            const entries = result.entries.map((entry) => ({
              key: entry.key.slice(namespace.length),
              value: entry.value,
            }))
            if (result.next === undefined) return {entries}
            return {entries, next: result.next.slice(namespace.length)}
          }),
        ),
  }
}
