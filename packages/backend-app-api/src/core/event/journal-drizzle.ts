import {and, asc, eq, gt, isNull, lte, sql} from 'drizzle-orm'
import {Effect, Layer} from 'effect'
import {isSqlError} from 'effect/sql/SqlError'
import * as Database from '../database/database.js'
import {sessions as SessionTable} from '../session/sql.js'
import * as EventJournal from './journal.js'
import {EventSequenceTable, EventTable} from './sql.js'

const storedEvent = (row: typeof EventTable.$inferSelect): EventJournal.StoredEvent => ({
  id: row.id,
  aggregateID: row.aggregate_id,
  seq: row.seq,
  created: row.created,
  type: row.type,
  data: row.data,
})

export const layerDrizzle = Layer.effect(
  EventJournal.Service,
  Effect.gen(function* () {
    const {db} = yield* Database.Service
    return EventJournal.Service.of({
      transaction: (effect) => db.transaction(() => effect).pipe(Effect.catchIf(isSqlError, Effect.die)),
      sequence: (aggregateID) =>
        db
          .select({seq: EventSequenceTable.seq, ownerID: EventSequenceTable.owner_id})
          .from(EventSequenceTable)
          .where(eq(EventSequenceTable.aggregate_id, aggregateID))
          .get()
          .pipe(Effect.orDie),
      latestSequence: (aggregateID) =>
        db
          .select({seq: EventSequenceTable.seq})
          .from(EventSequenceTable)
          .where(eq(EventSequenceTable.aggregate_id, aggregateID))
          .get()
          .pipe(
            Effect.orDie,
            Effect.map((row) => row?.seq ?? -1),
          ),
      advance: (aggregateID, seq, ownerID) =>
        db
          .insert(EventSequenceTable)
          .values([{aggregate_id: aggregateID, seq, owner_id: ownerID}])
          .onConflictDoUpdate({
            target: EventSequenceTable.aggregate_id,
            set: {
              seq: sql`max(${EventSequenceTable.seq}, ${seq})`,
              ...(ownerID ? {owner_id: ownerID} : {}),
            },
          })
          .run()
          .pipe(Effect.orDie, Effect.asVoid),
      setSequence: (aggregateID, seq) =>
        db
          .insert(EventSequenceTable)
          .values([{aggregate_id: aggregateID, seq}])
          .onConflictDoUpdate({target: EventSequenceTable.aggregate_id, set: {seq}})
          .run()
          .pipe(Effect.orDie, Effect.asVoid),
      claim: (aggregateID, ownerID) =>
        db
          .update(EventSequenceTable)
          .set({owner_id: ownerID})
          .where(eq(EventSequenceTable.aggregate_id, aggregateID))
          .run()
          .pipe(Effect.orDie, Effect.asVoid),
      eventAt: (aggregateID, seq) =>
        db
          .select()
          .from(EventTable)
          .where(and(eq(EventTable.aggregate_id, aggregateID), eq(EventTable.seq, seq)))
          .get()
          .pipe(
            Effect.orDie,
            Effect.map((row) => (row ? storedEvent(row) : undefined)),
          ),
      locate: (eventID) =>
        db
          .select({aggregateID: EventTable.aggregate_id, seq: EventTable.seq})
          .from(EventTable)
          .where(eq(EventTable.id, eventID))
          .get()
          .pipe(Effect.orDie),
      append: (events) =>
        db
          .insert(EventTable)
          .values(
            events.map((event) => ({
              id: event.id,
              aggregate_id: event.aggregateID,
              seq: event.seq,
              created: event.created,
              type: event.type,
              data: event.data,
            })),
          )
          .run()
          .pipe(Effect.orDie, Effect.asVoid),
      read: (aggregateID, after, through, limit) =>
        db
          .select()
          .from(EventTable)
          .where(and(eq(EventTable.aggregate_id, aggregateID), gt(EventTable.seq, after), lte(EventTable.seq, through)))
          .orderBy(asc(EventTable.seq))
          .limit(limit)
          .all()
          .pipe(
            Effect.orDie,
            Effect.map((rows) => rows.map(storedEvent)),
          ),
      remove: (aggregateID) =>
        Effect.gen(function* () {
          yield* db.delete(EventSequenceTable).where(eq(EventSequenceTable.aggregate_id, aggregateID)).run()
          yield* db.delete(EventTable).where(eq(EventTable.aggregate_id, aggregateID)).run()
        }).pipe(Effect.orDie),
      sessionAlive: (sessionID) =>
        db
          .select({id: SessionTable.id})
          .from(SessionTable)
          .where(and(eq(SessionTable.id, sessionID), isNull(SessionTable.deletedAt)))
          .get()
          .pipe(
            Effect.orDie,
            Effect.map((row) => row !== undefined),
          ),
    })
  }),
)
