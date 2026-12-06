import {Clock, Effect} from 'effect'
import {groupBy, mapValues, sumBy, uniq} from 'es-toolkit'
import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import type {LogGroup, LogsQueryOutput} from '@conciv/protocol'
import {isSessionId} from '@conciv/types/chat-types'
import {
  hasActivity,
  type Chart,
  type Overview,
  type Range,
  type Run,
  type SeriesRow,
  type SessionRow,
  type TotalRow,
} from './rpc.js'
import {bucketStart, readScope, type Scope} from './scope.js'

const ERRORS = 'level in ["error", "fatal"]'

const RUN_PAGE = 500

const TOP_SERVICES = 8

const RUN_GROUPS = ['completed', 'failed', 'other']

type SessionInfo = Effect.Success<ReturnType<Context['session']['get']>>

export type SessionId = Parameters<Context['session']['get']>[0]['sessionId']

type Entry = {readonly time: number; readonly group: string; readonly value: number}

export function currentScope(range: Range) {
  return Effect.map(Clock.currentTimeMillis, (now) => readScope(range, now))
}

function isoTime(time: number): string {
  return new Date(time).toISOString()
}

function listRuns(ctx: Context, scope: Scope, cursor?: string): Effect.Effect<readonly Run[]> {
  return ctx.session.runs.list({since: Math.max(0, scope.since), until: scope.until, limit: RUN_PAGE, cursor}).pipe(
    Effect.orDie,
    Effect.flatMap((page) =>
      page.next === null
        ? Effect.succeed(page.runs)
        : Effect.map(listRuns(ctx, scope, page.next), (rest) => [...page.runs, ...rest]),
    ),
  )
}

function countErrors(ctx: Context, scope: Scope, fields?: readonly string[]) {
  return ctx.logs
    .query({
      since: isoTime(scope.since),
      until: isoTime(scope.until),
      where: ERRORS,
      bucket: scope.bucket,
      groupBy: fields === undefined ? undefined : [...fields],
      limit: 2000,
    })
    .pipe(Effect.orDie)
}

function readService(group: LogGroup): string {
  return String(group.keys['service'] || 'unknown')
}

function logEntries(output: LogsQueryOutput, readGroup: (group: LogGroup) => string) {
  return output.groups.flatMap((group): Entry[] =>
    group.bucket === null ? [] : [{time: Date.parse(group.bucket), group: readGroup(group), value: group.count}],
  )
}

function readRunGroup(run: Run): string {
  if (run.status === 'completed' || run.status === 'failed') return run.status
  return 'other'
}

export function fillRows(scope: Scope, groups: readonly string[], entries: readonly Entry[]): SeriesRow[] {
  const placed = entries.flatMap((entry) => {
    const start = bucketStart(scope, entry.time)
    return start === undefined ? [] : [{...entry, id: `${start}|${entry.group}`}]
  })
  const sums = mapValues(
    groupBy(placed, (entry) => entry.id),
    (members) => sumBy(members, (member) => member.value),
  )
  return groups.flatMap((group) =>
    scope.starts.map((bucket) => {
      const id = `${bucket}|${group}`
      return {id, bucket, group, value: sums[id] ?? 0}
    }),
  )
}

function spark(scope: Scope, entries: readonly Entry[]) {
  const values = fillRows(scope, ['total'], entries).map((row) => row.value)
  return {value: sumBy(values, (value) => value), spark: values}
}

function runEntries(runs: readonly Run[], readValue: (run: Run) => number, readGroup: (run: Run) => string) {
  return runs.map((run) => ({time: run.startedAt, group: readGroup(run), value: readValue(run)}))
}

function readTotal() {
  return 'total'
}

export function readOverview(ctx: Context, scope: Scope): Effect.Effect<Overview> {
  return Effect.all([listRuns(ctx, scope), countErrors(ctx, scope)], {concurrency: 2}).pipe(
    Effect.map(([runs, errors]) => ({
      cost: spark(
        scope,
        runEntries(runs, (run) => run.usage?.totalCostUsd ?? 0, readTotal),
      ),
      runs: spark(
        scope,
        runEntries(runs, () => 1, readTotal),
      ),
      failedRuns: spark(
        scope,
        runEntries(runs, (run) => (run.status === 'failed' ? 1 : 0), readTotal),
      ),
      errors: spark(scope, logEntries(errors, readTotal)),
    })),
  )
}

function rankedErrorEntries(ctx: Context, scope: Scope) {
  return Effect.all([countErrors(ctx, scope, ['service']), readServiceTotals(ctx, scope)], {concurrency: 2}).pipe(
    Effect.map(([output, top]) => {
      const kept = top.map((row) => row.group)
      return logEntries(output, (group) => {
        const service = readService(group)
        return kept.includes(service) ? service : 'other'
      })
    }),
  )
}

export function seriesEntries(ctx: Context, scope: Scope, chart: Chart, ranked: boolean) {
  if (chart === 'errorsByService' && ranked) return rankedErrorEntries(ctx, scope)
  if (chart === 'errorsByService')
    return Effect.map(countErrors(ctx, scope, ['service']), (output) => logEntries(output, readService))
  if (chart === 'cost')
    return Effect.map(listRuns(ctx, scope), (runs) =>
      runEntries(
        runs,
        (run) => run.usage?.totalCostUsd ?? 0,
        () => 'cost',
      ),
    )
  return Effect.map(listRuns(ctx, scope), (runs) => runEntries(runs, () => 1, readRunGroup))
}

function seriesGroups(chart: Chart, entries: readonly Entry[]): readonly string[] {
  if (chart === 'cost') return ['cost']
  if (chart === 'runs') return RUN_GROUPS
  return uniq(entries.map((entry) => entry.group))
}

export function readSeries(ctx: Context, scope: Scope, chart: Chart) {
  return Effect.map(seriesEntries(ctx, scope, chart, true), (entries) => ({
    buckets: [...scope.starts],
    rows: fillRows(scope, seriesGroups(chart, entries), entries),
  }))
}

export function readRows(
  ctx: Context,
  scope: Scope,
  input: {readonly where?: string; readonly sort: 'asc' | 'desc'; readonly limit: number; readonly cursor?: string},
) {
  return ctx.logs
    .query({
      since: isoTime(scope.since),
      until: isoTime(scope.until),
      where: input.where,
      order: {by: 'timestamp', dir: input.sort},
      limit: input.limit,
      cursor: input.cursor,
    })
    .pipe(Effect.map((output) => ({events: output.events, next: output.next})))
}

export function readRuns(
  ctx: Context,
  scope: Scope,
  input: {readonly status?: Run['status'][]; readonly limit: number; readonly cursor?: string},
) {
  return ctx.session.runs
    .list({
      since: Math.max(0, scope.since),
      until: scope.until,
      status: input.status,
      limit: input.limit,
      cursor: input.cursor,
    })
    .pipe(Effect.orDie)
}

export function readServiceTotals(ctx: Context, scope: Scope): Effect.Effect<TotalRow[]> {
  return ctx.logs
    .query({
      since: isoTime(scope.since),
      until: isoTime(scope.until),
      where: ERRORS,
      groupBy: ['service'],
      order: {by: 'count', dir: 'desc'},
      limit: TOP_SERVICES,
    })
    .pipe(
      Effect.orDie,
      Effect.map((output) =>
        output.groups.map((group) => {
          const service = readService(group)
          return {id: service, group: service, value: group.count}
        }),
      ),
    )
}

export function readSessionRow(ctx: Context, session: SessionInfo): Effect.Effect<SessionRow> {
  return ctx.session.runs.list({sessionId: session.id, limit: RUN_PAGE}).pipe(
    Effect.orDie,
    Effect.map((page) => {
      const last = page.runs[0]
      return {
        id: session.id,
        title: session.title ?? null,
        cost: session.cost,
        tokens: session.tokens,
        created: session.time.created,
        updated: session.time.updated,
        harnessKind: session.model?.providerId ?? null,
        model: last?.model ?? null,
        lastRunAt: last?.startedAt ?? null,
        running: last?.status === 'running',
        runs: page.runs.length,
        failedRuns: page.runs.filter((run) => run.status === 'failed').length,
      }
    }),
  )
}

type SessionsInput = {readonly limit: number; readonly cursor?: string; readonly current?: string}

function readCurrentSession(ctx: Context, input: SessionsInput): Effect.Effect<SessionRow[]> {
  if (input.cursor !== undefined || input.current === undefined || !isSessionId(input.current)) {
    return Effect.succeed([])
  }
  return Effect.map(readSession(ctx, input.current), (row) => (row === null ? [] : [row]))
}

export function readSessions(ctx: Context, input: SessionsInput) {
  return ctx.session.list({limit: input.limit, cursor: input.cursor}).pipe(
    Effect.orDie,
    Effect.flatMap((page) =>
      Effect.map(
        Effect.all([
          readCurrentSession(ctx, input),
          Effect.forEach(page.data, (session) => readSessionRow(ctx, session), {concurrency: 4}),
        ]),
        ([current, listed]) => ({
          sessions: [...current, ...listed.filter((row) => row.id !== input.current && hasActivity(row, undefined))],
          next: page.cursor.next ?? null,
        }),
      ),
    ),
  )
}

export function readSession(ctx: Context, sessionId: SessionId): Effect.Effect<SessionRow | null> {
  return ctx.session.get({sessionId}).pipe(
    Effect.flatMap((session) => readSessionRow(ctx, session)),
    Effect.catch(() => Effect.succeed(null)),
  )
}
