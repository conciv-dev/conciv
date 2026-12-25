import {Log} from '@conciv/backend-plugin-api/effect'
import {and, desc, eq, inArray, isNull, sql} from 'drizzle-orm'
import {Clock, Effect} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {Revision} from '../model/mapping.js'
import {MeasurementSchema, type Measurement} from '../page/measurement.js'
import type {Retention} from '../pairing/retention.js'
import type {Swept} from '../services/images.js'
import type {StoreDatabase} from './mapping-store.js'
import {readings, runs, targets} from './store-schema.js'
import {sweepMachine, type SweptAsset} from './sweep-machine.js'

export type Recorded =
  | {readonly state: 'read'; readonly run: Revision; readonly said: Measurement}
  | {readonly state: 'reclaimed'; readonly run: Revision; readonly at: number}

const ONE_ROW = 1

const NOTHING = 0

const RECLAIMED = 'the reading this run recorded was reclaimed by the sweep at'

const sizeAsSent = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length

export const readingValues = (input: {readonly run: number; readonly said: Measurement; readonly at: number}) => ({
  run: input.run,
  measured: input.said.measured,
  unserved: input.said.unserved,
  probes: input.said.probes,
  bytes: sizeAsSent(input.said.measured),
  reclaimed: null,
  at: input.at,
})

const HOLDS_A_READING = sql`${readings.measured} is not null`

export const readRecordedReading = (input: {
  readonly db: StoreDatabase
  readonly project: string
  readonly route: string
}): Effect.Effect<Recorded | null, DesignError> =>
  Effect.gen(function* recorded() {
    const found = yield* input.db
      .select({
        run: readings.run,
        measured: readings.measured,
        unserved: readings.unserved,
        probes: readings.probes,
        reclaimed: readings.reclaimed,
      })
      .from(readings)
      .innerJoin(runs, eq(readings.run, runs.id))
      .innerJoin(targets, eq(runs.target, targets.id))
      .where(and(eq(targets.project, input.project), eq(targets.route, input.route)))
      .orderBy(desc(HOLDS_A_READING), desc(readings.at))
      .limit(ONE_ROW)
      .pipe(Effect.mapError((cause) => designErrors.STORE({detail: cause.message})))
    const row = found[0]
    if (row === undefined) return null
    const run = String(row.run)
    if (row.measured === null) return {state: 'reclaimed', run, at: row.reclaimed ?? NOTHING} satisfies Recorded
    const said = MeasurementSchema.safeParse({
      measured: row.measured,
      unserved: row.unserved,
      probes: row.probes,
    })
    if (!said.success) return yield* Effect.fail(designErrors.STORE({detail: z.prettifyError(said.error)}))
    return {state: 'read', run, said: said.data} satisfies Recorded
  })

export const reclaimedReason = (recorded: Extract<Recorded, {state: 'reclaimed'}>): string =>
  `${RECLAIMED} ${String(recorded.at)}`

const REACHABLE = sql<number>`exists (select 1 from runs where runs.run_id = ${readings.run})`

const heldReadings = (db: StoreDatabase): Effect.Effect<readonly SweptAsset[], DesignError> =>
  db
    .select({run: readings.run, bytes: readings.bytes, at: readings.at, reachable: REACHABLE.mapWith(Number)})
    .from(readings)
    .where(isNull(readings.reclaimed))
    .pipe(
      Effect.map((rows) =>
        rows.map((row) => ({
          digest: String(row.run),
          bytes: row.bytes,
          at: row.at,
          reachable: row.reachable !== NOTHING,
        })),
      ),
      Effect.mapError((cause) => designErrors.STORE({detail: cause.message})),
    )

export const sweepReadings = Effect.fn('design.sweep.readings')(function* sweep(input: {
  readonly db: StoreDatabase
  readonly retention: Retention
  readonly plan: boolean
}) {
  const held = yield* heldReadings(input.db)
  const now = yield* Clock.currentTimeMillis
  const decided = sweepMachine(
    {hash: `${String(now)}:${String(held.length)}`, assets: held, now, retention: input.retention},
    null,
  )
  if (!input.plan && decided.take.length > NOTHING)
    yield* input.db
      .update(readings)
      .set({measured: null, reclaimed: now})
      .where(inArray(readings.run, decided.take.map(Number)))
      .pipe(
        Effect.asVoid,
        Effect.mapError((cause) => designErrors.STORE({detail: cause.message})),
        Effect.uninterruptible,
      )
  const swept: Swept = {
    took: decided.take,
    bytes: decided.bytes,
    held: decided.held,
    kept: held.length - decided.take.length,
    stopped: decided.stopped,
    plan: input.plan,
  }
  yield* Log.info(
    input.plan
      ? 'design read what a sweep of the readings it recorded would take and took nothing'
      : 'design swept the page readings its oldest runs recorded',
    {...swept, took: swept.took.length, ceilingBytes: input.retention.ceilingBytes},
  )
  return swept
})
