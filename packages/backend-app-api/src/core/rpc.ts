export {define} from '@conciv/protocol/schema/rpc'
export type {Definition, EventPayload, Failure} from '@conciv/protocol/schema/rpc'

import type {RpcClient, RpcDomain, RpcHandlers} from '@conciv/backend-plugin-api/effect/rpc'
import * as Rpc from '@conciv/protocol/schema/rpc'
import * as Event from '@conciv/protocol/schema/event'
import type * as Tool from '@conciv/protocol/schema/tool'
import type {StandardSchemaV1} from '@standard-schema/spec'
import {Context, Deferred, Effect, JsonSchema, Layer, Option, Schema, SchemaRepresentation, Stream} from 'effect'
import {EvlogError} from 'evlog'
import * as Bus from './bus.js'
import {coreErrors} from '@conciv/errors'
import * as Location from './location.js'
import {optional, statics} from './schema.js'
import {inputJsonSchema} from './tool/runtime.js'
import {Log} from '@internal/log'

export interface Interface {
  readonly register: (plugin: string) => RpcDomain['register']
  readonly routePrefix: (rpcId: string) => `/plugins/${string}` | undefined
  readonly client: <D extends Rpc.Definition>(definition: D) => RpcClient<D, Rpc.SystemError, never, unknown>
  readonly call: (rpcId: string, method: string, input: unknown) => Effect.Effect<unknown, Rpc.Failure>
  readonly close: Effect.Effect<void>
}

export const Service = Context.Service<Interface>('@conciv/Rpc')

const Declared = Schema.Struct({type: Schema.String, data: Schema.optional(Schema.Unknown)})

const makeDeclaredError = (type: string, message: string, data?: unknown): EvlogError =>
  coreErrors.RPC_DECLARED_ERROR({type, message, internal: {type, data}})

const readDeclared = (error: unknown) =>
  EvlogError.isEvlogError(error) && error.code === coreErrors.RPC_DECLARED_ERROR.code
    ? Schema.decodeUnknownOption(Declared)(error.internal).pipe(
        Option.map((declared) => ({...declared, message: error.message})),
      )
    : Option.none()

export interface BoundRoute extends Rpc.Route {
  readonly rpcId: string
  readonly name: string
  readonly prefix: `/plugins/${string}`
  readonly call: (input: unknown) => Effect.Effect<unknown, Rpc.Failure>
}

interface Registration {
  readonly plugin: string
  readonly definition: Rpc.Definition
  readonly handlers: Readonly<Record<string, Function>>
  readonly routes: readonly BoundRoute[]
}

function invalidRoute(issues: string) {
  return coreErrors.RPC_INPUT_INVALID({issues})
}

const declaredRoutes = Effect.fn('Rpc.routes')(function* (pluginId: string, definition: Rpc.Definition) {
  const routes = []
  for (const [name, method] of Object.entries(definition.methods)) {
    if (method.route === undefined) continue
    const parsed = Rpc.Route.safeParse(method.route)
    const label = `${definition.id}.${name}`
    if (!parsed.success) return yield* Effect.fail(invalidRoute(`${label}: ${parsed.error.message}`))
    if (!pluginId || pluginId === '.' || pluginId === '..' || !pluginId.isWellFormed())
      return yield* Effect.fail(invalidRoute(`${label}: invalid plugin id`))
    const prefix = `/plugins/${encodeURIComponent(pluginId)}` as const
    const {path} = parsed.data
    const params = path.split('/').filter((part) => part.startsWith('{'))
    if (params.length) {
      const {properties} = yield* Effect.try({
        try: () => inputJsonSchema(method.input),
        catch: () => invalidRoute(`${label}: cannot read input properties for ${path}`),
      })
      for (const param of params) {
        if (!properties || !Object.hasOwn(properties, param.slice(1, -1)))
          return yield* Effect.fail(invalidRoute(`${label}: missing input property for ${param}`))
      }
    }
    routes.push({...parsed.data, rpcId: definition.id, name, prefix})
  }
  return routes
})

function collision(routes: readonly BoundRoute[]) {
  const seen = new Map<string, string>()
  for (const route of routes) {
    const address = route.prefix + route.path.replaceAll(/\{[^}]+\}/g, '{}')
    const name = `${route.rpcId}.${route.name}`
    const other = seen.get(address)
    if (other) return invalidRoute(`Duplicate GET ${route.prefix}${route.path}: ${other} and ${name}`)
    seen.set(address, name)
  }
}

export const PublishRoutes = Context.Service<(routes: readonly BoundRoute[]) => void>('@conciv/Rpc/PublishRoutes')

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const publish = yield* PublishRoutes
    const bus = yield* Bus.Service
    const location = yield* Location.Service
    const ref = Location.Ref.make({directory: location.directory, workspaceId: location.workspaceId})
    const closed = yield* Deferred.make<void>()
    const callContext = {
      error: (type: string, message: string, data?: unknown) => makeDeclaredError(type, message, data),
    }
    const registrations = new Map<string, Registration[]>()
    const routes = () => Array.from(registrations.values()).flatMap((stack) => stack.at(-1)?.routes ?? [])
    const routePrefix = (rpcId: string) => registrations.get(rpcId)?.at(-1)?.routes[0]?.prefix
    const definitions = new WeakMap<
      Rpc.Definition,
      ReadonlyMap<string, {readonly event: Rpc.EventDefinition; readonly definition: Event.Definition}>
    >()
    const eventsFor = (definition: Rpc.Definition) => {
      const existing = definitions.get(definition)
      if (existing) return existing
      const events = new Map(
        Object.entries(definition.events).map(([name, event]) => [
          name,
          {event, definition: eventDefinition(eventType(definition, name))},
        ]),
      )
      definitions.set(definition, events)
      return events
    }

    const register = (plugin: string) =>
      Effect.fn('Rpc.register')(function* <const D extends Rpc.Definition>(
        definition: D,
        handlers: RpcHandlers<NoInfer<D>>,
      ) {
        const declared = yield* declaredRoutes(plugin, definition)
        const entry: Registration = {
          plugin,
          definition,
          handlers,
          routes: declared.map((route) => ({...route, call: (input) => invoke(entry, {name: route.name, input})})),
        }
        const publishRoutes = () => {
          if (entry.routes.length) publish(routes())
        }
        const dispose = Effect.sync(() => {
          const remaining = (registrations.get(definition.id) ?? []).filter((candidate) => candidate !== entry)
          if (remaining.length === 0) {
            registrations.delete(definition.id)
            return
          }
          registrations.set(definition.id, remaining)
        }).pipe(Effect.andThen(Effect.sync(publishRoutes)))
        yield* Effect.acquireRelease(
          Effect.gen(function* () {
            const stack = registrations.get(definition.id) ?? []
            const owner = stack.at(-1)?.plugin
            if (owner !== undefined && owner !== plugin)
              return yield* Effect.fail(coreErrors.RPC_ALREADY_REGISTERED({id: definition.id, owner, plugin}))
            if (entry.routes.length || stack.at(-1)?.routes.length) {
              const error = collision([...routes(), ...entry.routes])
              if (error) return yield* Effect.fail(error)
              if (stack.length) return yield* Effect.fail(invalidRoute(`Duplicate routed RPC: ${definition.id}`))
            }
            registrations.set(definition.id, [...stack, entry])
            publishRoutes()
          }),
          () => dispose,
        )

        const events = eventsFor(definition)
        return {
          dispose,
          events: {
            emit: Effect.fn('Rpc.emit')(function* (...args: Rpc.EventInput<D>) {
              const registered = events.get(args[0])
              if (!registered)
                return yield* Effect.fail(coreErrors.RPC_UNKNOWN_EVENT({event: `${definition.id}.${args[0]}`}))
              const event = registered.event
              const data = (yield* encode(event.schema, args[1])) as Readonly<Record<string, unknown>>
              return yield* bus
                .publish(registered.definition, data, {
                  location: ref,
                })
                .pipe(Effect.asVoid)
            }),
          },
        }
      })

    const call = (rpcId: string, name: string, input: unknown) =>
      Effect.suspend(() => {
        const entry = registrations.get(rpcId)?.at(-1)
        return entry
          ? invoke(entry, {name, input})
          : Effect.fail(failure('rpc.unavailable', `RPC is unavailable: ${rpcId}`))
      })

    const invoke = Effect.fn('Rpc.call')(function* (
      entry: Registration,
      {name, input}: {name: string; input: unknown},
    ) {
      const rpcId = entry.definition.id
      yield* Effect.annotateCurrentSpan({'rpc.id': rpcId, 'rpc.method': name})
      if (yield* Deferred.isDone(closed))
        return yield* Effect.fail(failure('rpc.unavailable', `RPC is unavailable: ${rpcId}`))
      const method = entry.definition.methods[name]
      const handler = entry.handlers[name]
      if (!Object.hasOwn(entry.definition.methods, name) || !Object.hasOwn(entry.handlers, name) || !method || !handler)
        return yield* Effect.fail(failure('rpc.method_not_found', `Unknown RPC method: ${rpcId}.${name}`))
      const parsed = yield* parse(method.input, input).pipe(
        Effect.mapError((error) => failure('rpc.invalid_input', errorMessage(error, 'Invalid RPC input'))),
      )
      const result = yield* Effect.suspend(() => {
        const execution: Effect.Effect<unknown, unknown> = handler(parsed, callContext)
        return execution
      }).pipe(
        Effect.catch((error) => encodeError(method, error)),
        Effect.catchDefect((defect) =>
          Log.error('rpc handler failed', {rpc: rpcId, method: name, cause: defect}).pipe(
            Effect.andThen(Effect.fail(failure('rpc.internal', 'RPC call failed'))),
          ),
        ),
        Effect.raceFirst(
          Deferred.await(closed).pipe(
            Effect.andThen(Effect.fail(failure('rpc.unavailable', `RPC is unavailable: ${rpcId}`))),
          ),
        ),
      )
      return yield* encode(method.output, result).pipe(
        Effect.mapError((error) => failure('rpc.invalid_output', errorMessage(error, 'Invalid RPC output'))),
      )
    })

    const client = <D extends Rpc.Definition>(definition: D): RpcClient<D, Rpc.SystemError, never, unknown> => {
      const events = eventsFor(definition)
      const methods = Object.fromEntries(
        Object.entries(definition.methods).map(([name, method]) => [
          name,
          (input: unknown) =>
            call(definition.id, name, input).pipe(
              Effect.catch((error) => decodeError(method, error)),
              Effect.flatMap((value) => read(method.output, value).pipe(Effect.catch((cause) => Effect.die(cause)))),
            ),
        ]),
      )
      return {
        ...methods,
        events: {
          subscribe: <Name extends keyof D['events'] & string>(name: Name) => {
            const registered = events.get(name)
            if (!registered) return Stream.fail(coreErrors.RPC_UNKNOWN_EVENT({event: `${definition.id}.${name}`}))
            return bus.subscribe(registered.definition).pipe(
              Stream.provideService(Location.Service, location),
              Stream.mapEffect((payload) => logicalEvent(definition, name, payload, ref)),
            )
          },
        },
      } as RpcClient<D, Rpc.SystemError, never, unknown>
    }

    return Service.of({
      register,
      routePrefix,
      call,
      client,
      close: Deferred.succeed(closed, undefined).pipe(Effect.asVoid),
    })
  }),
)

const fields = {
  id: Event.Id,
  created: Schema.Finite,
  metadata: optional(Schema.Record(Schema.String, Schema.Unknown)),
  location: optional(Location.Ref),
}
const EventData = Schema.Record(Schema.String, Schema.Unknown)

function eventType<const D extends Rpc.Definition, const Name extends keyof D['events'] & string>(
  definition: D,
  name: Name,
): `rpc.${D['id']}.${Name}` {
  return `rpc.${definition.id}.${name}`
}

export function eventDefinition(type: `rpc.${string}`): Event.Definition & Schema.Codec<unknown, unknown> {
  const data = EventData
  return Schema.Struct({...fields, type: Schema.Literal(type), data}).pipe(
    statics(() => ({type, durability: 'ephemeral' as const, durable: undefined, data})),
  ) satisfies Event.EphemeralDefinition<string, typeof data>
}

function parse(schema: Tool.ValueSchema, value: unknown): Effect.Effect<unknown, unknown> {
  if (Schema.isSchema(schema)) return Schema.decodeUnknownEffect(schema)(value)
  if (isStandardSchema(schema)) {
    return Effect.gen(function* () {
      const parsed = yield* Effect.try({try: () => schema['~standard'].validate(value), catch: (cause) => cause})
      const result =
        parsed instanceof Promise ? yield* Effect.tryPromise({try: () => parsed, catch: (cause) => cause}) : parsed
      if (result.issues)
        return yield* Effect.fail(
          coreErrors.RPC_INPUT_INVALID({issues: result.issues.map((issue) => issue.message).join('\n')}),
        )
      return result.value
    })
  }
  return Effect.try({
    try: () =>
      Schema.make<Schema.Codec<unknown>>(
        SchemaRepresentation.fromJsonSchemaDocument(JsonSchema.fromSchemaDraft2020_12(schema)).ast,
      ),
    catch: (cause) => cause,
  }).pipe(Effect.flatMap((codec) => Schema.decodeUnknownEffect(codec)(value)))
}

function encode(schema: Tool.ValueSchema, value: unknown): Effect.Effect<unknown, unknown> {
  return Schema.isSchema(schema) ? Schema.encodeUnknownEffect(schema)(value) : parse(schema, value)
}

function encodeError(method: Rpc.Method, error: unknown): Effect.Effect<never, Rpc.Failure> {
  const declared = readDeclared(error)
  if (Option.isNone(declared)) return Effect.die(error)
  const {type, message, data} = declared.value
  const schema = method.errors?.[type]
  if (!method.errors || !Object.hasOwn(method.errors, type) || !schema) {
    return Effect.die(coreErrors.RPC_UNDECLARED_ERROR({type}))
  }
  return encode(schema, data).pipe(
    Effect.catch((cause) => Effect.die(cause)),
    Effect.flatMap((encoded) => Effect.fail(failure(type, message, encoded))),
  )
}

function decodeError(method: Rpc.Method, error: Rpc.Failure): Effect.Effect<never, Rpc.Failure> {
  const schema = method.errors?.[error.type]
  if (!method.errors || !Object.hasOwn(method.errors, error.type) || !schema) return Effect.fail(error)
  return read(schema, error.data).pipe(
    Effect.catch((cause) => Effect.die(cause)),
    Effect.flatMap((data) => Effect.fail(failure(error.type, error.message, data))),
  )
}

function failure(type: string, message: string, data?: unknown): Rpc.Failure {
  return data === undefined ? {type, message} : {type, message, data}
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return fallback
}

function isStandardSchema(schema: Tool.ValueSchema): schema is Extract<Tool.ValueSchema, StandardSchemaV1> {
  return '~standard' in schema
}

function read(schema: Tool.ValueSchema, value: unknown): Effect.Effect<unknown, unknown> {
  return Schema.isSchema(schema) ? Schema.decodeUnknownEffect(schema)(value) : Effect.succeed(value)
}

const logicalEvent = Effect.fn('Rpc.logicalEvent')(function* <
  D extends Rpc.Definition,
  Name extends keyof D['events'] & string,
>(
  definition: D,
  name: Name,
  payload: Event.Payload,
  ref: Location.Ref,
): Effect.fn.Return<Rpc.EventPayload<D, Name>, unknown> {
  const event = definition.events[name]
  if (!event) return yield* Effect.fail(coreErrors.RPC_UNKNOWN_EVENT({event: `${definition.id}.${name}`}))
  const data = yield* read(event.schema, payload.data)
  return {
    ...payload,
    type: eventType(definition, name),
    data,
    location: ref,
  } as Rpc.EventPayload<D, Name>
})
