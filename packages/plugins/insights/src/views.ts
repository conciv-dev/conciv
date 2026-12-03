import {Clock, Effect, Queue} from 'effect'
import {isEqual, keyBy, uniq} from 'es-toolkit'
import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import {currentScope, fillRows, readOverview, readSeries, readServiceTotals, seriesEntries} from './procedures.js'
import type {LiveView, ResultRow, SeriesRow} from './rpc.js'
import {openScope} from './scope.js'

const LEASE_MS = 60_000

const QUIET = '1 second'

type Watched = {readonly view: LiveView; readonly rows: readonly ResultRow[]; readonly expiresAt: number}

export type Results = {readonly key: string; readonly upserts: ResultRow[]; readonly deletes: string[]}

function isSeriesRow(row: ResultRow): row is SeriesRow {
  return 'bucket' in row
}

function computeOverview(ctx: Context, range: LiveView['scope']['range']) {
  return Effect.flatMap(currentScope(range), (scope) =>
    Effect.map(readOverview(ctx, scope), (tiles): ResultRow[] => [
      {id: 'cost', ...tiles.cost},
      {id: 'runs', ...tiles.runs},
      {id: 'failedRuns', ...tiles.failedRuns},
      {id: 'errors', ...tiles.errors},
    ]),
  )
}

function computeSeries(
  ctx: Context,
  view: Extract<LiveView, {kind: 'series'}>,
  previous: readonly SeriesRow[],
): Effect.Effect<readonly ResultRow[]> {
  return Effect.gen(function* () {
    const scope = yield* currentScope(view.scope.range)
    const open = openScope(scope)
    const lastOpen = Math.max(...previous.map((row) => row.bucket))
    if (lastOpen === open.since) {
      const entries = yield* seriesEntries(ctx, open, view.chart, false)
      const known = uniq(previous.map((row) => row.group))
      if (entries.every((entry) => known.includes(entry.group)))
        return [...previous.filter((row) => row.bucket !== lastOpen), ...fillRows(open, known, entries)]
    }
    return (yield* readSeries(ctx, scope, view.chart)).rows
  })
}

function compute(ctx: Context, view: LiveView, previous: readonly ResultRow[]): Effect.Effect<readonly ResultRow[]> {
  if (view.kind === 'overview') return computeOverview(ctx, view.scope.range)
  if (view.kind === 'services')
    return Effect.flatMap(currentScope(view.scope.range), (scope) => readServiceTotals(ctx, scope))
  return computeSeries(ctx, view, previous.filter(isSeriesRow))
}

function diff(key: string, previous: readonly ResultRow[], next: readonly ResultRow[]): Results {
  const before = keyBy(previous, (row) => row.id)
  const after = keyBy(next, (row) => row.id)
  return {
    key,
    upserts: next.filter((row) => !isEqual(before[row.id], row)),
    deletes: previous.filter((row) => !Object.hasOwn(after, row.id)).map((row) => row.id),
  }
}

export const makeViews = Effect.fn('insights.views')(function* (
  ctx: Context,
  emit: (results: Results) => Effect.Effect<void>,
) {
  const watched = new Map<string, Watched>()
  const triggers = yield* Queue.dropping<true>(1)

  const sweep = (now: number) =>
    [...watched].filter(([, entry]) => entry.expiresAt <= now).forEach(([key]) => watched.delete(key))

  const watch = (view: LiveView) =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis
      sweep(now)
      const key = JSON.stringify(view)
      const existing = watched.get(key)
      if (existing !== undefined) {
        watched.set(key, {...existing, expiresAt: now + LEASE_MS})
        return {key, rows: [...existing.rows]}
      }
      const rows = yield* compute(ctx, view, [])
      watched.set(key, {view, rows, expiresAt: now + LEASE_MS})
      return {key, rows: [...rows]}
    })

  const unwatch = (key: string) =>
    Effect.map(Clock.currentTimeMillis, (now) => {
      sweep(now)
      return watched.delete(key)
    })

  const refreshOne = (key: string, entry: Watched) =>
    Effect.gen(function* () {
      const rows = yield* compute(ctx, entry.view, entry.rows)
      const current = watched.get(key)
      if (current === undefined) return
      watched.set(key, {...current, rows})
      const results = diff(key, current.rows, rows)
      if (results.upserts.length > 0 || results.deletes.length > 0) yield* emit(results)
    })

  const refresh = Effect.gen(function* () {
    sweep(yield* Clock.currentTimeMillis)
    yield* Effect.forEach([...watched], ([key, entry]) => refreshOne(key, entry), {discard: true})
  }).pipe(Effect.catchCause((cause) => Effect.logError('[insights] recomputing the watched views failed', cause)))

  yield* Queue.take(triggers).pipe(
    Effect.andThen(refresh),
    Effect.andThen(Effect.sleep(QUIET)),
    Effect.forever,
    Effect.forkScoped({startImmediately: true}),
  )

  return {watch, unwatch, changed: Queue.offer(triggers, true)}
})
