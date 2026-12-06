import {Context, Effect, Exit, Layer, Ref, Semaphore} from 'effect'
import * as EventJournal from './journal.js'

interface State {
  readonly sequences: ReadonlyMap<string, EventJournal.Sequence>
  readonly events: ReadonlyMap<string, readonly EventJournal.StoredEvent[]>
  readonly byId: ReadonlyMap<string, EventJournal.Location>
}

export interface MemoryOptions {
  readonly sessionAlive?: (sessionID: string) => Effect.Effect<boolean>
}

const TransactionHolder = Context.Reference<Semaphore.Semaphore | undefined>('@conciv/EventJournal/memory/holder', {
  defaultValue: () => undefined,
})

const withEntry = <Key, Value>(map: ReadonlyMap<Key, Value>, key: Key, value: Value) => new Map(map).set(key, value)

const withoutEntry = <Key, Value>(map: ReadonlyMap<Key, Value>, key: Key) => {
  const next = new Map(map)
  next.delete(key)
  return next
}

export function layerMemory(options?: MemoryOptions) {
  return Layer.effect(
    EventJournal.Service,
    Effect.gen(function* () {
      const state = yield* Ref.make<State>({sequences: new Map(), events: new Map(), byId: new Map()})
      const semaphore = yield* Semaphore.make(1)

      const locked = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        Effect.gen(function* () {
          if ((yield* TransactionHolder) === semaphore) return yield* effect
          return yield* semaphore.withPermit(effect)
        })

      const read = <A>(select: (current: State) => A) => locked(Ref.get(state).pipe(Effect.map(select)))
      const write = (change: (current: State) => State) => locked(Ref.update(state, change))

      const transaction = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        locked(
          Effect.gen(function* () {
            const snapshot = yield* Ref.get(state)
            return yield* effect.pipe(
              Effect.provideService(TransactionHolder, semaphore),
              Effect.onExit((exit) => (Exit.isSuccess(exit) ? Effect.void : Ref.set(state, snapshot))),
            )
          }),
        )

      return EventJournal.Service.of({
        transaction,
        sequence: (aggregateID) => read((current) => current.sequences.get(aggregateID)),
        latestSequence: (aggregateID) => read((current) => current.sequences.get(aggregateID)?.seq ?? -1),
        advance: (aggregateID, seq, ownerID) =>
          write((current) => {
            const existing = current.sequences.get(aggregateID)
            const next = existing
              ? {seq: Math.max(existing.seq, seq), ownerID: ownerID ? ownerID : existing.ownerID}
              : {seq, ownerID: ownerID ?? null}
            return {...current, sequences: withEntry(current.sequences, aggregateID, next)}
          }),
        setSequence: (aggregateID, seq) =>
          write((current) => {
            const existing = current.sequences.get(aggregateID)
            const next = existing ? {...existing, seq} : {seq, ownerID: null}
            return {...current, sequences: withEntry(current.sequences, aggregateID, next)}
          }),
        claim: (aggregateID, ownerID) =>
          write((current) => {
            const existing = current.sequences.get(aggregateID)
            if (!existing) return current
            return {...current, sequences: withEntry(current.sequences, aggregateID, {...existing, ownerID})}
          }),
        eventAt: (aggregateID, seq) =>
          read((current) => current.events.get(aggregateID)?.find((event) => event.seq === seq)),
        locate: (eventID) => read((current) => current.byId.get(eventID)),
        append: (events) =>
          write((current) =>
            events.reduce(
              (next, event) => ({
                ...next,
                events: withEntry(next.events, event.aggregateID, [
                  ...(next.events.get(event.aggregateID) ?? []),
                  event,
                ]),
                byId: withEntry(next.byId, event.id, {aggregateID: event.aggregateID, seq: event.seq}),
              }),
              current,
            ),
          ),
        read: (aggregateID, after, through, limit) =>
          read((current) =>
            (current.events.get(aggregateID) ?? [])
              .filter((event) => event.seq > after && event.seq <= through)
              .toSorted((left, right) => left.seq - right.seq)
              .slice(0, limit),
          ),
        remove: (aggregateID) =>
          write((current) => ({
            sequences: withoutEntry(current.sequences, aggregateID),
            events: withoutEntry(current.events, aggregateID),
            byId: new Map([...current.byId].filter(([, location]) => location.aggregateID !== aggregateID)),
          })),
        sessionAlive: options?.sessionAlive ?? (() => Effect.succeed(false)),
      })
    }),
  )
}
