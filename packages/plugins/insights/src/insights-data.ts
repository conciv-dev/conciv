import {onCleanup} from 'solid-js'
import {rangeStart} from './format.js'
import {logsWhere} from './logs-where.js'
import {minDelay} from '@conciv/frontend-plugin-api'
import type {QueryClient} from '@conciv/client/solid'
import {queryCollectionOptions} from '@tanstack/query-db-collection'
import type {PluginClient, QueryUtils, RpcEventPayload} from '@conciv/client'
import {
  hasActivity,
  type Insights,
  type LiveView,
  type Range,
  type ResultRow,
  type Run,
  RUN_STATUSES,
  type RunStatus,
  type SessionRow,
} from './rpc.js'
import {
  BasicIndex,
  type Collection,
  createCollection,
  extractSimpleComparisons,
  type LoadSubsetOptions,
  parseOrderByExpression,
  type SyncConfig,
  type SyncConfigRes,
} from '@tanstack/solid-db'

export type InsightsClient = PluginClient<typeof Insights>

export type LogRow = Awaited<ReturnType<InsightsClient['rows']>>['events'][number]

export type ResultEntry = {
  readonly view: string
  readonly key: string
  readonly id: string
  readonly value: number
  readonly spark: readonly number[] | null
  readonly bucket: number | null
  readonly group: string | null
}

type Page<Row> = {readonly rows: readonly Row[]; readonly next: string | null}

type ReadPage<Row> = (cursor: string | undefined, limit: number, signal: AbortSignal) => Promise<Page<Row>>

type Lease = {
  readers: number
  key: string | undefined
  readonly timer: ReturnType<typeof setInterval>
  readonly loaded: Promise<void>
}

type SyncParams = Parameters<SyncConfig<ResultEntry, string>['sync']>[0]

const RENEW_MS = 30_000

const PAGE_MAX = 500

function entryKey(entry: Pick<ResultEntry, 'key' | 'id'>): string {
  return `${entry.key}|${entry.id}`
}

function toEntry(view: string, key: string, row: ResultRow): ResultEntry {
  if ('spark' in row) return {view, key, id: row.id, value: row.value, spark: row.spark, bucket: null, group: null}
  if ('bucket' in row)
    return {view, key, id: row.id, value: row.value, spark: null, bucket: row.bucket, group: row.group}
  return {view, key, id: row.id, value: row.value, spark: null, bucket: null, group: row.group}
}

function readWatchedView(options: LoadSubsetOptions): string | undefined {
  const found = extractSimpleComparisons(options.where).find(
    (comparison) => comparison.operator === 'eq' && comparison.field.join('.') === 'view',
  )
  return typeof found?.value === 'string' ? found.value : undefined
}

function watchViews(rpc: InsightsClient, known: ReadonlyMap<string, LiveView>, params: SyncParams): SyncConfigRes {
  const leases = new Map<string, Lease>()
  const views = new Map<string, string>()

  const apply = (view: string, key: string, upserts: readonly ResultRow[], deletes: readonly string[]) => {
    params.begin()
    upserts.forEach((row) => {
      const entry = toEntry(view, key, row)
      params.write({type: params.collection.has(entryKey(entry)) ? 'update' : 'insert', value: entry})
    })
    deletes
      .map((id) => entryKey({key, id}))
      .filter((stored) => params.collection.has(stored))
      .forEach((stored) => params.write({type: 'delete', key: stored}))
    return params.commit()
  }

  const replace = (view: string, key: string, rows: readonly ResultRow[]) => {
    const fresh = new Set(rows.map((row) => row.id))
    const stale = params.collection.toArray
      .filter((entry) => entry.key === key && !fresh.has(entry.id))
      .map((entry) => entry.id)
    return apply(view, key, rows, stale)
  }

  const watch = async (view: string) => {
    const live = known.get(view)
    if (live === undefined) throw new Error(`Insights has no view ${view}`)
    const watched = await rpc.watch({view: live})
    views.set(watched.key, view)
    const lease = leases.get(view)
    if (lease !== undefined) lease.key = watched.key
    await replace(view, watched.key, watched.rows)
  }

  const renew = (view: string) =>
    watch(view).then(
      () => params.reportHealthy(),
      (error: unknown) => params.reportError(error),
    )

  const release = (view: string, lease: Lease) => {
    clearInterval(lease.timer)
    leases.delete(view)
    if (lease.key === undefined) return
    views.delete(lease.key)
    void apply(
      view,
      lease.key,
      [],
      params.collection.toArray.filter((entry) => entry.view === view).map((entry) => entry.id),
    )
    void rpc.unwatch({key: lease.key}).catch(() => undefined)
  }

  const stopResults = rpc.events.on('results', (event) => {
    const view = views.get(event.data.key)
    if (view === undefined) return
    void apply(view, event.data.key, event.data.upserts, event.data.deletes)
  })

  params.markReady()

  return {
    loadSubset: (options) => {
      const view = readWatchedView(options)
      if (view === undefined) return true
      const held = leases.get(view)
      if (held !== undefined) {
        held.readers += 1
        return held.loaded
      }
      const lease: Lease = {
        readers: 1,
        key: undefined,
        timer: setInterval(() => void renew(view), RENEW_MS),
        loaded: watch(view),
      }
      leases.set(view, lease)
      return lease.loaded
    },
    unloadSubset: (options) => {
      const view = readWatchedView(options)
      const lease = view === undefined ? undefined : leases.get(view)
      if (view === undefined || lease === undefined) return
      lease.readers -= 1
      if (lease.readers > 0) return
      release(view, lease)
    },
    cleanup: () => {
      stopResults()
      leases.forEach((lease, view) => release(view, lease))
    },
  }
}

function resultsCollection(rpc: InsightsClient, known: ReadonlyMap<string, LiveView>) {
  return createCollection<ResultEntry, string>({
    getKey: entryKey,
    syncMode: 'on-demand',
    sync: {rowUpdateMode: 'full', sync: (params) => watchViews(rpc, known, params)},
  })
}

async function gather<Row>(
  read: ReadPage<Row>,
  wanted: number | undefined,
  signal: AbortSignal,
  held: readonly Row[],
  cursor: string | undefined,
): Promise<readonly Row[]> {
  if (wanted !== undefined && held.length >= wanted) return held
  const page = await read(cursor, Math.min(PAGE_MAX, wanted === undefined ? PAGE_MAX : wanted - held.length), signal)
  const rows = [...held, ...page.rows]
  if (page.next === null) return rows
  return gather(read, wanted, signal, rows, page.next)
}

async function readWindow<Row>(
  read: ReadPage<Row>,
  options: LoadSubsetOptions | undefined,
  signal: AbortSignal,
): Promise<Row[]> {
  const offset = options?.offset ?? 0
  const wanted = options?.limit === undefined ? undefined : offset + options.limit
  const rows = await gather(read, wanted, signal, [], undefined)
  return rows.slice(offset, wanted)
}

function readSort(options: LoadSubsetOptions | undefined): 'asc' | 'desc' {
  return parseOrderByExpression(options?.orderBy)[0]?.direction ?? 'desc'
}

function isRunStatus(value: unknown): value is RunStatus {
  return RUN_STATUSES.some((status) => status === value)
}

function readStatuses(options: LoadSubsetOptions | undefined): RunStatus[] | undefined {
  const found = extractSimpleComparisons(options?.where).find((comparison) => comparison.field.join('.') === 'status')
  if (found === undefined) return undefined
  const values: unknown[] = Array.isArray(found.value) ? found.value : [found.value]
  return values.filter(isRunStatus)
}

function logsCollection(rpc: InsightsClient, queryClient: QueryClient, range: Range, plumbing: boolean) {
  return createCollection(
    queryCollectionOptions({
      queryKey: rpc.rows.key({input: {scope: {range}, where: logsWhere(undefined, plumbing)}}),
      syncMode: 'on-demand',
      autoIndex: 'eager',
      defaultIndexType: BasicIndex,
      queryClient,
      getKey: (event: LogRow) => event.id,
      queryFn: (context) => {
        const options = context.meta?.loadSubsetOptions
        const where = logsWhere(options?.where, plumbing)
        const sort = readSort(options)
        return minDelay(
          readWindow<LogRow>(
            (cursor, limit, signal) =>
              rpc
                .rows({scope: {range}, where, sort, limit, cursor}, {signal})
                .then((page) => ({rows: page.events, next: page.next})),
            options,
            context.signal,
          ),
        )
      },
    }),
  )
}

function runsCollection(rpc: InsightsClient, queryClient: QueryClient, range: Range) {
  return createCollection(
    queryCollectionOptions({
      queryKey: rpc.runs.key({input: {scope: {range}}}),
      syncMode: 'on-demand',
      autoIndex: 'eager',
      defaultIndexType: BasicIndex,
      queryClient,
      getKey: (run: Run) => run.runId,
      queryFn: (context) => {
        const options = context.meta?.loadSubsetOptions
        const status = readStatuses(options)
        return minDelay(
          readWindow<Run>(
            (cursor, limit, signal) =>
              rpc
                .runs({scope: {range}, status, limit, cursor}, {signal})
                .then((page) => ({rows: page.runs, next: page.next})),
            options,
            context.signal,
          ),
        )
      },
    }),
  )
}

function sessionsCollection(rpc: InsightsClient, queryClient: QueryClient, current: string | undefined) {
  return createCollection(
    queryCollectionOptions({
      queryKey: rpc.sessions.key({input: {current}}),
      syncMode: 'on-demand',
      autoIndex: 'eager',
      defaultIndexType: BasicIndex,
      queryClient,
      getKey: (session: SessionRow) => session.id,
      queryFn: (context) =>
        minDelay(
          readWindow<SessionRow>(
            (cursor, limit, signal) =>
              rpc.sessions({limit, cursor, current}, {signal}).then((page) => ({rows: page.sessions, next: page.next})),
            context.meta?.loadSubsetOptions,
            context.signal,
          ),
        ),
    }),
  )
}

type RowChange = RpcEventPayload<typeof Insights, 'rowChanged'>['data']

type LogsCollection = ReturnType<typeof logsCollection>
type RunsCollection = ReturnType<typeof runsCollection>
type SessionsCollection = ReturnType<typeof sessionsCollection>

export type InsightsData = {
  readonly results: ReturnType<typeof resultsCollection>
  readonly viewId: (view: LiveView) => string
  readonly logs: (range: Range, plumbing: boolean) => LogsCollection
  readonly runs: (range: Range) => RunsCollection
  readonly sessions: (current: string | undefined) => SessionsCollection
}

function isSyncing(collection: Pick<Collection, 'status'>): boolean {
  return collection.status === 'ready'
}

export function createInsightsData(rpc: InsightsClient, queryClient: QueryClient, utils: QueryUtils): InsightsData {
  const known = new Map<string, LiveView>()
  const results = resultsCollection(rpc, known)
  const sessions = new Map<string, SessionsCollection>()
  const logs = new Map<string, LogsCollection>()
  const runs = new Map<Range, RunsCollection>()

  const readSessions = (current: string | undefined): SessionsCollection => {
    const scope = current ?? ''
    const found = sessions.get(scope)
    if (found !== undefined) return found
    const made = sessionsCollection(rpc, queryClient, current)
    sessions.set(scope, made)
    return made
  }

  const readLogs = (range: Range, plumbing: boolean): LogsCollection => {
    const scope = `${range}|${plumbing}`
    const found = logs.get(scope)
    if (found !== undefined) return found
    const made = logsCollection(rpc, queryClient, range, plumbing)
    logs.set(scope, made)
    return made
  }

  const readRuns = (range: Range): RunsCollection => {
    const found = runs.get(range)
    if (found !== undefined) return found
    const made = runsCollection(rpc, queryClient, range)
    runs.set(range, made)
    return made
  }

  const writeRun = (run: Run) =>
    [...runs]
      .filter(
        ([range, collection]) =>
          isSyncing(collection) && (collection.has(run.runId) || run.startedAt >= rangeStart(range)),
      )
      .map(([, collection]) => collection.utils.writeUpsert(run))

  const writeSession = (change: Extract<RowChange, {table: 'sessions'}>): Promise<unknown> =>
    Promise.all(
      [...sessions]
        .filter(([, collection]) => isSyncing(collection))
        .map(([scope, collection]) => {
          const kept = 'upsert' in change && hasActivity(change.upsert, scope === '' ? undefined : scope)
          if (kept) return collection.utils.writeUpsert(change.upsert)
          const id = 'upsert' in change ? change.upsert.id : change.delete
          return collection.has(id) ? collection.utils.writeDelete(id) : Promise.resolve()
        }),
    )

  const changeRun = (run: Run): Promise<unknown> =>
    Promise.all([
      ...writeRun(run),
      queryClient.invalidateQueries({queryKey: utils.runs.list.key({input: {sessionId: run.sessionId}})}),
    ])

  const stopRows = rpc.events.on('rowChanged', (event) =>
    event.data.table === 'runs'
      ? changeRun(event.data.upsert).then(() => undefined)
      : writeSession(event.data).then(() => undefined),
  )

  onCleanup(() => {
    stopRows()
    void results.cleanup()
    sessions.forEach((collection) => void collection.cleanup())
    logs.forEach((collection) => void collection.cleanup())
    runs.forEach((collection) => void collection.cleanup())
  })

  const viewId = (view: LiveView): string => {
    const id = JSON.stringify(view)
    known.set(id, view)
    return id
  }

  return {results, viewId, logs: readLogs, runs: readRuns, sessions: readSessions}
}
