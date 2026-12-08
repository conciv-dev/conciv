import type {ConcivEvent} from '@conciv/client'
import type {SelectedEvent, SubscribeOptions} from '@conciv/client'

type EventType = Exclude<ConcivEvent['type'], 'server.connected'>

export interface EventDomain {
  readonly subscribe: <Type extends EventType = EventType>(
    options?: SubscribeOptions<Type>,
  ) => AsyncIterable<SelectedEvent<ConcivEvent, Type>>
  /** @remarks Handles each event in its own unit of work, `<plugin id>.<event type>`, for as long as the plugin runs; a handler that throws logs the failure on its event's unit and the next event is still handled. */
  readonly on: <Type extends EventType>(
    types: ReadonlyArray<Type>,
    handle: (event: SelectedEvent<ConcivEvent, Type>) => Promise<void> | void,
  ) => Promise<void>
}
