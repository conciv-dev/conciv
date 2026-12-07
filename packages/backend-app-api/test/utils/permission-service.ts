import {Effect, Layer, Schema, type Scope} from 'effect'
import {
  Agent,
  Bus,
  EventJournalMemory,
  Identifier,
  Location,
  Permission,
  PermissionSaved,
  PluginHooks,
  SessionSchema,
} from '../../src/backend-app-api.js'

export const sessionId = SessionSchema.Id.make('ses_permission_test')

const location = Layer.effect(
  Location.Service,
  Schema.decodeUnknownEffect(Location.Info)({
    directory: '/workspace',
    project: {id: 'prj_permission_test', directory: '/workspace', canonical: '/workspace'},
  }).pipe(Effect.orDie),
)

const askingSession = Layer.succeed(Permission.PermissionSessions, {
  get: () => Effect.succeed({permissions: [{action: '*', resource: '*', effect: 'ask' as const}]}),
})

const bus = Bus.configured().pipe(Layer.provide(EventJournalMemory.layerMemory()))

const permissions = Permission.layer.pipe(
  Layer.provideMerge(Agent.layer),
  Layer.provideMerge(bus),
  Layer.provide(PermissionSaved.layerMemory),
  Layer.provide(PluginHooks.layer),
  Layer.provide(askingSession),
  Layer.provideMerge(location),
  Layer.provideMerge(Layer.succeed(Identifier.Service, Identifier.makeMaker())),
)

export const run = <A, E>(effect: Effect.Effect<A, E, Permission.Interface | Bus.Interface | Scope.Scope>) =>
  Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(permissions)))
