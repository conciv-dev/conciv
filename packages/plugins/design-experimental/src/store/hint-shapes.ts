import {Effect} from 'effect'
import {findings} from './store-schema.js'
import {refiledFinding} from './findings.js'
import type {StoreDatabase} from './database.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {and, eq, notInArray, or, sql} from 'drizzle-orm'
import {FIELDS_A_STORED_HINT_MAY_PREDATE, FIELDS_A_STORED_HINT_MAY_STILL_CARRY, HINT_KINDS} from '../hints/hint.js'

const NOTHING = 0

const SAID_EXAMPLES = 3

const olderThanTheVocabulary = () =>
  or(
    notInArray(findings.kind, [...HINT_KINDS]),
    ...FIELDS_A_STORED_HINT_MAY_PREDATE.map((added) =>
      and(eq(findings.kind, added.kind), sql`json_type(${findings.hint}, ${`$.${added.field}`}) is null`),
    ),
    ...FIELDS_A_STORED_HINT_MAY_STILL_CARRY.map((dropped) =>
      and(eq(findings.kind, dropped.kind), sql`json_type(${findings.hint}, ${`$.${dropped.field}`}) is not null`),
    ),
  )

export const carryStoredHintsForward = (db: StoreDatabase) =>
  Effect.gen(function* () {
    const stored = yield* db.select().from(findings).where(olderThanTheVocabulary()).orderBy(findings.seq)
    if (stored.length === NOTHING) return
    const refiled = stored.map((row) => ({row, carried: refiledFinding(row)}))
    const carried = refiled.flatMap(({row, carried: one}) => (one === null ? [] : [{row, one}]))
    const dropped = refiled.flatMap(({row, carried: one}) => (one === null ? [row] : []))
    for (const {row, one} of carried)
      yield* db
        .update(findings)
        .set({hint: one.hint, states: one.states, statement: one.statement, cause: one.cause})
        .where(eq(findings.seq, row.seq))
    for (const row of dropped) yield* db.delete(findings).where(eq(findings.seq, row.seq))
    yield* Log.warn('design store held findings written before the vocabulary that reads them, and refiled them', {
      carried: carried.length,
      carriedKinds: [...new Set(carried.map(({row}) => row.kind))],
      dropped: dropped.length,
      droppedKinds: [...new Set(dropped.map((row) => row.kind))],
      droppedRevisions: [...new Set(dropped.map((row) => row.revision))].slice(NOTHING, SAID_EXAMPLES),
    })
  }).pipe(Effect.uninterruptible)
