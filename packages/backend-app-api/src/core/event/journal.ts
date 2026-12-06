import {Context, type Effect} from 'effect'
import type * as Event from '@conciv/protocol/schema/event'

export interface StoredEvent {
  readonly id: Event.Id
  readonly aggregateID: string
  readonly seq: number
  readonly created: number
  readonly type: string
  readonly data: Record<string, unknown>
}

export interface Sequence {
  readonly seq: number
  readonly ownerID: string | null
}

export interface Location {
  readonly aggregateID: string
  readonly seq: number
}

export interface Interface {
  readonly transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
  readonly sequence: (aggregateID: string) => Effect.Effect<Sequence | undefined>
  readonly latestSequence: (aggregateID: string) => Effect.Effect<number>
  readonly advance: (aggregateID: string, seq: number, ownerID?: string) => Effect.Effect<void>
  readonly setSequence: (aggregateID: string, seq: number) => Effect.Effect<void>
  readonly claim: (aggregateID: string, ownerID: string) => Effect.Effect<void>
  readonly eventAt: (aggregateID: string, seq: number) => Effect.Effect<StoredEvent | undefined>
  readonly locate: (eventID: Event.Id) => Effect.Effect<Location | undefined>
  readonly append: (events: readonly StoredEvent[]) => Effect.Effect<void>
  readonly read: (
    aggregateID: string,
    after: number,
    through: number,
    limit: number,
  ) => Effect.Effect<readonly StoredEvent[]>
  readonly remove: (aggregateID: string) => Effect.Effect<void>
  readonly sessionAlive: (sessionID: string) => Effect.Effect<boolean>
}

export const Service = Context.Service<Interface>('@conciv/EventJournal')
