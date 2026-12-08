import type * as Event from '@conciv/protocol/schema/event'
import type * as EventManifest from '@conciv/protocol/schema/event-manifest'
import type * as Location from '@conciv/protocol/schema/location'
import type {Effect, Scope, Stream} from 'effect'

type RpcEvent = {
  readonly id: Event.Id
  readonly created: number
  readonly metadata?: {readonly [x: string]: unknown}
  readonly type: `rpc.${string}`
  readonly location: Location.PublicRef
  readonly data: {readonly [x: string]: unknown}
}

type EventSubscribeOutput = EventManifest.ServerEvent | RpcEvent

type SelectedEvent<A extends {readonly type: string}, Type extends string> = A extends unknown
  ? [Extract<Type, A['type']>] extends [never]
    ? never
    : A
  : never

type EventType = EventSubscribeOutput['type']

export interface EventDomain {
  readonly subscribe: <Type extends EventType = EventType>(input?: {
    readonly types?: ReadonlyArray<Type>
  }) => Stream.Stream<SelectedEvent<EventSubscribeOutput, Type>, unknown>
  /** @remarks Handles each event in its own unit of work, `<plugin id>.<event type>`, in a fiber of the plugin's scope; a handler that fails logs the failure on its event's unit and the next event is still handled. */
  readonly on: <Type extends EventType>(
    types: ReadonlyArray<Type>,
    handle: (event: SelectedEvent<EventSubscribeOutput, Type>) => Effect.Effect<void, unknown>,
  ) => Effect.Effect<void, never, Scope.Scope>
}
