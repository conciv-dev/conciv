import {Log} from '@conciv/backend-plugin-api/effect'
import {and, eq, inArray, isNotNull, isNull, sql} from 'drizzle-orm'
import {Clock, Effect} from 'effect'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {Revision} from '../model/mapping.js'
import type {Retention, RevisionRetention} from '../pairing/retention.js'
import type {Swept} from '../services/images.js'
import type {StoreDatabase} from './mapping-store.js'
import {ballots, designs, observations, runs, targets} from './store-schema.js'
import {sweepMachine, type SweptAsset} from './sweep-machine.js'

const NOTHING = 0

export type RevisionTable = 'ballots' | 'observations'

type HeldRevision = {
  readonly revision: number
  readonly target: number
  readonly at: number
  readonly bytes: number
}

const BALLOT_BYTES = sql<number>`sum(length(${ballots.leftKey}) + length(${ballots.candidateKey}) + length(${ballots.terms}))`

const OBSERVATION_BYTES = sql<number>`sum(length(${observations.object}) + coalesce(length(${observations.parentKey}), 0) + coalesce(length(${observations.name}), 0) + coalesce(length(${observations.text}), 0) + coalesce(length(${observations.fingerprint}), 0) + coalesce(length(${observations.appearance}), 0) + coalesce(length(${observations.unitKey}), 0))`

const newestPerTarget = (held: readonly HeldRevision[], keep: number): ReadonlySet<number> => {
  const byTarget = new Map<number, HeldRevision[]>()
  for (const one of held) {
    const mine = byTarget.get(one.target) ?? []
    byTarget.set(one.target, mine)
    mine.push(one)
  }
  const kept = new Set<number>()
  for (const mine of byTarget.values())
    for (const one of mine.toSorted((first, second) => second.revision - first.revision).slice(NOTHING, keep))
      kept.add(one.revision)
  return kept
}

const heldBallots = (db: StoreDatabase): Effect.Effect<readonly HeldRevision[], DesignError> =>
  db
    .select({
      revision: ballots.revision,
      target: runs.target,
      at: runs.at,
      bytes: BALLOT_BYTES.mapWith(Number),
    })
    .from(ballots)
    .innerJoin(runs, eq(ballots.revision, runs.id))
    .where(isNull(runs.ballotsReclaimed))
    .groupBy(ballots.revision, runs.target, runs.at)
    .pipe(Effect.mapError((cause) => designErrors.STORE({detail: cause.message})))

const heldObservations = (db: StoreDatabase): Effect.Effect<readonly HeldRevision[], DesignError> =>
  db
    .select({
      revision: observations.revision,
      target: runs.target,
      at: runs.at,
      bytes: OBSERVATION_BYTES.mapWith(Number),
    })
    .from(observations)
    .innerJoin(runs, eq(observations.revision, runs.id))
    .where(isNull(runs.observationsReclaimed))
    .groupBy(observations.revision, runs.target, runs.at)
    .pipe(Effect.mapError((cause) => designErrors.STORE({detail: cause.message})))

const NEWEST_COVERING = sql<number>`max(${observations.revision})`

const coveringRevisions = (db: StoreDatabase): Effect.Effect<ReadonlySet<number>, DesignError> =>
  db
    .select({revision: NEWEST_COVERING.mapWith(Number)})
    .from(observations)
    .innerJoin(runs, eq(observations.revision, runs.id))
    .groupBy(runs.target, observations.widthFrom, observations.widthTo)
    .pipe(
      Effect.map((rows) => new Set(rows.map((row) => row.revision))),
      Effect.mapError((cause) => designErrors.STORE({detail: cause.message})),
    )

const readSwept = (held: readonly HeldRevision[], reachable: ReadonlySet<number>): readonly SweptAsset[] =>
  held.map((one) => ({
    digest: String(one.revision),
    bytes: one.bytes,
    at: one.at,
    reachable: reachable.has(one.revision),
  }))

const takeRevisions = (input: {
  readonly db: StoreDatabase
  readonly of: RevisionTable
  readonly take: readonly number[]
  readonly at: number
}): Effect.Effect<void, DesignError> =>
  input.db
    .transaction((tx) =>
      Effect.gen(function* take() {
        if (input.of === 'ballots') yield* tx.delete(ballots).where(inArray(ballots.revision, [...input.take]))
        else yield* tx.delete(observations).where(inArray(observations.revision, [...input.take]))
        yield* tx
          .update(runs)
          .set(input.of === 'ballots' ? {ballotsReclaimed: input.at} : {observationsReclaimed: input.at})
          .where(inArray(runs.id, [...input.take]))
      }),
    )
    .pipe(
      Effect.asVoid,
      Effect.mapError((cause) => designErrors.STORE({detail: cause.message})),
      Effect.uninterruptible,
    )

const sweepRevisions = (input: {
  readonly db: StoreDatabase
  readonly of: RevisionTable
  readonly retention: RevisionRetention
  readonly plan: boolean
}): Effect.Effect<Swept, DesignError> =>
  Effect.gen(function* sweep() {
    const held = input.of === 'ballots' ? yield* heldBallots(input.db) : yield* heldObservations(input.db)
    const pinned = input.of === 'ballots' ? new Set<number>() : yield* coveringRevisions(input.db)
    const newest = newestPerTarget(held, input.retention.keepRevisions)
    const reachable = new Set([...newest, ...pinned])
    const now = yield* Clock.currentTimeMillis
    const decided = sweepMachine(
      {
        hash: `${input.of}:${String(now)}:${String(held.length)}`,
        assets: readSwept(held, reachable),
        now,
        retention: input.retention,
      },
      null,
    )
    if (!input.plan && decided.take.length > NOTHING)
      yield* takeRevisions({db: input.db, of: input.of, take: decided.take.map(Number), at: now})
    return {
      took: decided.take,
      bytes: decided.bytes,
      held: decided.held,
      kept: held.length - decided.take.length,
      stopped: decided.stopped,
      plan: input.plan,
    } satisfies Swept
  })

const DESIGN_KEY = '\u0000'

const designKey = (row: {readonly file: string; readonly node: string; readonly version: string | null}): string =>
  [row.file, row.node, row.version ?? ''].join(DESIGN_KEY)

const DESIGN_BYTES = sql<number>`length(${designs.document})`

const STILL_NAMED = sql<number>`exists (select 1 from ${targets} where ${targets.designFile} = ${designs.file} and ${targets.designNode} = ${designs.node})`

const sweepDesigns = (input: {
  readonly db: StoreDatabase
  readonly retention: Retention
  readonly plan: boolean
}): Effect.Effect<Swept, DesignError> =>
  Effect.gen(function* sweep() {
    const held = yield* input.db
      .select({
        file: designs.file,
        node: designs.node,
        version: designs.version,
        bytes: DESIGN_BYTES.mapWith(Number),
        at: designs.at,
        reachable: STILL_NAMED.mapWith(Number),
      })
      .from(designs)
      .where(isNotNull(designs.document))
      .pipe(Effect.mapError((cause) => designErrors.STORE({detail: cause.message})))
    const now = yield* Clock.currentTimeMillis
    const decided = sweepMachine(
      {
        hash: `designs:${String(now)}:${String(held.length)}`,
        assets: held.map((row) => ({
          digest: designKey(row),
          bytes: row.bytes,
          at: row.at,
          reachable: row.reachable !== NOTHING,
        })),
        now,
        retention: input.retention,
      },
      null,
    )
    const taken = new Set(decided.take)
    const rows = held.filter((row) => taken.has(designKey(row)))
    if (!input.plan && rows.length > NOTHING)
      for (const row of rows)
        yield* input.db
          .update(designs)
          .set({document: null, reclaimed: now})
          .where(
            and(
              eq(designs.file, row.file),
              eq(designs.node, row.node),
              row.version === null ? isNull(designs.version) : eq(designs.version, row.version),
            ),
          )
          .pipe(
            Effect.asVoid,
            Effect.mapError((cause) => designErrors.STORE({detail: cause.message})),
            Effect.uninterruptible,
          )
    return {
      took: decided.take,
      bytes: decided.bytes,
      held: decided.held,
      kept: held.length - decided.take.length,
      stopped: decided.stopped,
      plan: input.plan,
    } satisfies Swept
  })

export type StoreSwept = {
  readonly ballots: Swept
  readonly observations: Swept
  readonly designs: Swept
}

export const sweepKeptRows = Effect.fn('design.sweep.rows')(function* keep(input: {
  readonly db: StoreDatabase
  readonly ballots: RevisionRetention
  readonly observations: RevisionRetention
  readonly designs: Retention
  readonly plan: boolean
}) {
  const cast = yield* sweepRevisions({db: input.db, of: 'ballots', retention: input.ballots, plan: input.plan})
  const sighted = yield* sweepRevisions({
    db: input.db,
    of: 'observations',
    retention: input.observations,
    plan: input.plan,
  })
  const read = yield* sweepDesigns({db: input.db, retention: input.designs, plan: input.plan})
  const swept: StoreSwept = {ballots: cast, observations: sighted, designs: read}
  yield* Log.info(
    input.plan
      ? 'design read what a sweep of the rows its runs leave behind would take and took nothing'
      : 'design swept the rows its oldest runs left behind',
    {
      ballotRevisions: cast.took.length,
      ballotBytes: cast.bytes,
      ballotsStopped: cast.stopped,
      observationRevisions: sighted.took.length,
      observationBytes: sighted.bytes,
      observationsStopped: sighted.stopped,
      designs: read.took.length,
      designBytes: read.bytes,
      designsStopped: read.stopped,
      plan: input.plan,
    },
  )
  return swept
})

export const readReclaimedRows = (input: {
  readonly db: StoreDatabase
  readonly revision: Revision
  readonly of: RevisionTable
}): Effect.Effect<number | null, DesignError> =>
  input.db
    .select({
      ballotsReclaimed: runs.ballotsReclaimed,
      observationsReclaimed: runs.observationsReclaimed,
    })
    .from(runs)
    .where(eq(runs.id, Number.parseInt(input.revision, 10)))
    .limit(1)
    .pipe(
      Effect.map((found) => {
        const row = found[0]
        if (row === undefined) return null
        return input.of === 'ballots' ? row.ballotsReclaimed : row.observationsReclaimed
      }),
      Effect.mapError((cause) => designErrors.STORE({detail: cause.message})),
    )
