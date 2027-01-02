import type {EvlogError} from 'evlog'
import {fileURLToPath} from 'node:url'
import {Log} from '@internal/log/effect'
import {aborted} from '../lib/aborted.js'
import {extname, resolve} from 'node:path'
import {sameCwd} from '@conciv/harness/cwd'
import {createORPCClient} from '@orpc/client'
import type {RouterClient} from '@orpc/server'
import {pageAfter} from '@conciv/harness/page'
import {historyOperations} from '@conciv/harness'
import {RPCLink} from '@orpc/client/message-port'
import type {HarnessAdapter} from '@conciv/harness'
import {sessionHarnesses} from '../../db/schema.js'
import type {ConcivDb} from '../../db/connection.js'
import type {EngineRuntime} from '../lib/logging.js'
import type {SessionsChange} from '@conciv/protocol'
import {and, eq, inArray, isNotNull} from 'drizzle-orm'
import type {Found, NativePage} from './session-rows.js'
import {HarnessSessionId} from '@conciv/types/chat-types'
import {MessageChannel, Worker} from 'node:worker_threads'
import type {SearchIndexRouter} from './search-index-worker.js'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {sessions} from '@conciv/backend-app-api/core/session/sql'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {difference, keyBy, sortBy, uniq, xor, zipObject} from 'es-toolkit'
import {type LogSettingsInterface, unit, type UnitRuntime} from '@internal/log/server'
import {catalogError, causeFrom, engineErrors, engineRuntimeErrors} from '@conciv/errors'
import {Context, Effect, Exit, Fiber, FileSystem, Layer, PubSub, Queue, Scope, Semaphore, Stream} from 'effect'
import type {
  HarnessHistory,
  HarnessListCursor,
  HarnessListPage,
  HarnessListScope,
  HarnessSessionMeta,
  HarnessSessionPage,
} from '@conciv/types/harness-types'

type SessionSearchDeps = {
  db: ConcivDb
  cwd: string
  harnesses: readonly HarnessAdapter[]
  runtime: UnitRuntime<LogSettingsInterface>
}

export type SessionSearch = {
  listed: Effect.Effect<void, EvlogError>
  changes(signal: AbortSignal | undefined): AsyncIteratorObject<SessionsChange, unknown, void>
  pages(term: string, page: HarnessListPage, everywhere: boolean): Effect.Effect<NativePage[], EvlogError>
  retitle(harnessKind: string, nativeId: HarnessSessionId, title: string): Effect.Effect<void, EvlogError>
  cover(cwd: string): void
}

type Indexed = {harness: HarnessAdapter; history: HarnessHistory}

type Hit = {harnessKind: string; meta: HarnessSessionMeta; found: Found}

type SearchIndex = RouterClient<SearchIndexRouter>

type IndexState = Awaited<ReturnType<SearchIndex['states']>>[number]

type Listing = Parameters<SearchIndex['read']>[0]['listing']

type Listed = {source: Indexed; meta: HarnessSessionMeta; cwd: string; title: string; current: IndexState | undefined}

type TitlePass = {complete: boolean; changed: boolean; unread: Listed[]}

type Running = {
  index: SearchIndex
  worker: Worker
  stopped: AbortController
  titled: Set<HarnessListScope>
  writes: Semaphore.Semaphore
}

const REFRESH_PAGE = Number.MAX_SAFE_INTEGER

const TYPO_MIN_LENGTH = 4

const LIVE_REINDEX_MS = 30_000

export const Search = Context.Service<SessionSearch>('@conciv/SessionSearch')

export function sessionSearchLayer(deps: SessionSearchDeps) {
  return Layer.effect(Search, makeSearch(deps))
}

const makeSearch = Effect.fn('core.sessions.createSearch')(function* (
  deps: SessionSearchDeps,
): Effect.fn.Return<SessionSearch, never, Scope.Scope | LogSettingsInterface> {
  const indexed = deps.harnesses.flatMap((harness): Indexed[] =>
    harness.capabilities.transcriptHistory && harness.history !== undefined
      ? [{harness, history: harness.history}]
      : [],
  )
  const project: HarnessListScope = {cwd: deps.cwd}
  const allFolders: HarnessListScope = {everywhere: true}
  const state: {
    running: Running | null
    version: number
    scopes: HarnessListScope[]
  } = {
    running: null,
    version: Date.now(),
    scopes: [project],
  }
  const indexedChanges = yield* Effect.acquireRelease(PubSub.sliding<SessionsChange>(1), PubSub.shutdown)

  const indexedChanged = (): void => {
    state.version += 1
    PubSub.publishUnsafe(indexedChanges, {version: state.version})
  }

  const lifetime = yield* Effect.scope
  const refreshes = yield* Effect.acquireRelease(Queue.dropping<void>(1), Queue.shutdown)
  const refresh = (): void => {
    Queue.offerUnsafe(refreshes, undefined)
  }
  const titlePasses = Effect.fnUntraced(function* (running: Running, scope: HarnessListScope) {
    const passes = yield* Effect.forEach(indexed, (source) =>
      Effect.andThen(Effect.yieldNow, titlePass(running, source, scope)),
    )
    if (passes.every((pass) => pass.complete)) running.titled.add(scope)
    if (passes.some((pass) => pass.changed)) indexedChanged()
    return passes.flatMap((pass) => pass.unread)
  })

  const rebuild = Effect.fn('core.sessions.rebuildIndex')(function* () {
    const running = state.running
    if (!running) return
    yield* Effect.gen(function* () {
      for (const scope of state.scopes.slice()) {
        const unread = yield* running.writes.withPermit(titlePasses(running, scope))
        if (yield* textPass(running, unread)) indexedChanged()
      }
    }).pipe(Effect.raceFirst(aborted(running.stopped.signal)))
  })

  const folderScoped = (cwd: string): boolean => state.scopes.some((scope) => 'cwd' in scope && sameCwd(scope.cwd, cwd))

  const titlePass = (running: Running, source: Indexed, scope: HarnessListScope): Effect.Effect<TitlePass> =>
    Effect.gen(function* () {
      const folder = 'cwd' in scope ? scope.cwd : null
      const scoped =
        folder === null
          ? yield* Effect.forkChild(
              Effect.forEach(
                state.scopes.flatMap((listed) => ('cwd' in listed ? [listed.cwd] : [])),
                resolveFolder,
                {concurrency: 8},
              ),
            )
          : null
      const walked = yield* listedSessions(source.history, scope)
      const unscoped =
        scoped === null ? {kept: walked, folders: {}} : yield* keepUnscoped(walked, Fiber.join(scoped), {})
      const metas = folder !== null && scope !== project ? walked.filter((meta) => meta.cwd === folder) : unscoped.kept
      const titles = yield* rowTitles(deps.db, {harnessKind: source.harness.id, metas})
      const statesOwned = Effect.gen(function* () {
        const rows = yield* Effect.tryPromise({
          try: (signal) => running.index.states({harness: source.harness.id}, indexOptions(running, signal)),
          catch: indexFailed('read indexed sessions'),
        })
        if (scoped === null) return rows.filter((row) => folder !== null && sameCwd(row.cwd, folder))
        return (yield* keepUnscoped(rows, Fiber.join(scoped), unscoped.folders)).kept
      })
      const states = keyBy(yield* statesOwned, (row) => row.id)
      const listed = metas.map((meta): Listed => {
        const id = formatDocumentId(source.harness.id, meta.id)
        const cwd = folder ?? meta.cwd
        return {source, meta, cwd, title: titles.get(meta.id) ?? meta.derivedTitle, current: states[id]}
      })
      const listedIds = listed.map(({meta}) => formatDocumentId(source.harness.id, meta.id))
      const gone = difference(Object.keys(states), listedIds)
      yield* Effect.tryPromise({
        try: (signal) => running.index.remove({ids: gone}, indexOptions(running, signal)),
        catch: indexFailed('remove stale sessions'),
      })
      const retitled = listed.filter((entry) => !sameListing(entry.current, entry))
      yield* Effect.tryPromise({
        try: (signal) => running.index.list({listings: retitled.map(buildListing)}, indexOptions(running, signal)),
        catch: indexFailed('index session titles'),
      })
      const indexedIds = (yield* statesOwned).map((row) => row.id)
      const mismatched = xor(indexedIds, listedIds)
      if (mismatched.length > 0) {
        yield* Log.error('[core] the search index and its session list disagree', {
          harness: source.harness.id,
          mismatched,
        })
      }
      return {
        complete: mismatched.length === 0,
        changed: gone.length > 0 || retitled.length > 0,
        unread: listed.filter(unreadNow),
      }
    }).pipe(
      Effect.provide(NodeFileSystem.layer),
      Effect.catch((error) =>
        Effect.as(
          running.stopped.signal.aborted
            ? Effect.void
            : Log.error('[core] indexing the sessions for search failed, a later search retries', {
                harness: source.harness.id,
                cause: error,
              }),
          {complete: false, changed: false, unread: []},
        ),
      ),
    )

  const widenEverywhere = Effect.fn('core.sessions.widenIndex')(function* (running: Running) {
    if (!state.scopes.includes(allFolders)) state.scopes.push(allFolders)
    const pending = state.scopes.filter((scope) => !running.titled.has(scope))
    if (pending.length === 0) return
    yield* running.writes
      .withPermit(
        Effect.forEach(pending, (scope) => (running.titled.has(scope) ? Effect.void : titlePasses(running, scope)), {
          discard: true,
        }),
      )
      .pipe(Effect.raceFirst(aborted(running.stopped.signal).pipe(Effect.andThen(Effect.interrupt))))
  })

  const textPass = Effect.fn('core.sessions.indexText')(function* (running: Running, unread: Listed[]) {
    const ordered = sortBy(unread, [(entry) => entry.meta.sizeBytes ?? 0])
    let changed = false
    for (const entry of ordered) {
      const now = Date.now()
      const current = entry.current
      const text = yield* historyOperations(entry.source.history)
        .messages(entry.cwd, entry.meta.id)
        .pipe(
          Effect.map(readText),
          Effect.catch((error) =>
            Effect.as(
              current === undefined || current.read || current.readAt === 0
                ? Log.error(
                    '[core] reading a session for search failed, it is found by its title until a later search reads it',
                    {harness: entry.source.harness.id, nativeId: entry.meta.id, cause: error},
                  )
                : Effect.void,
              null,
            ),
          ),
        )
      const stored = yield* Effect.tryPromise({
        try: (signal) =>
          running.index.read({listing: buildListing(entry), text, readAt: now}, indexOptions(running, signal)),
        catch: indexFailed('index session text'),
      }).pipe(running.writes.withPermit)
      if (stored && text !== null) changed = true
    }
    return changed
  })

  const searchHits = Effect.fn('core.sessions.searchIndex')(function* (
    running: Running,
    term: string,
    after: HarnessListCursor | null,
    limit: number,
    everywhere: boolean,
  ): Effect.fn.Return<Hit[], EvlogError> {
    const found = yield* Effect.tryPromise({
      try: (signal) =>
        running.index.search(
          {term, tolerance: typoTolerance(term), cwd: everywhere ? null : deps.cwd, after, limit},
          indexOptions(running, signal),
        ),
      catch: indexFailed('search the session index'),
    })
    return found.flatMap((hit) => {
      const harness = indexed.find((source) => source.harness.id === hit.harness)?.harness
      if (harness === undefined) return []
      const nativeId = HarnessSessionId.safeParse(hit.id.slice(harness.id.length + 1))
      if (!nativeId.success) return []
      return [
        {
          harnessKind: harness.id,
          meta: {
            id: nativeId.data,
            cwd: hit.cwd,
            derivedTitle: hit.title,
            updatedAt: hit.updatedAt,
            sizeBytes: hit.sizeBytes,
          },
          found: {excerpt: hit.excerpt, matched: hit.matched},
        },
      ]
    })
  })

  const starting = yield* Semaphore.make(1)
  yield* Queue.take(refreshes).pipe(
    Effect.andThen(
      rebuild().pipe(
        Effect.catch((cause) =>
          state.running?.stopped.signal.aborted
            ? Effect.void
            : Log.error('[core] indexing the sessions for search failed, a later search retries', {cause}),
        ),
        unit('sessions.index'),
      ),
    ),
    Effect.forever,
    Effect.forkScoped,
  )

  return {
    listed: Effect.gen(function* () {
      if (state.running !== null || lifetime.state._tag === 'Closed') return
      const owner = yield* Scope.fork(lifetime)
      const running = yield* startIndex(deps.runtime, (worker) => {
        if (state.running?.worker === worker) state.running = null
        deps.runtime.forkUnit('sessions.index', Scope.close(owner, Exit.void))
      }).pipe(
        Scope.provide(owner),
        Effect.onError((cause) => Scope.close(owner, Exit.failCause(cause))),
      )
      if (owner.state._tag === 'Closed') return
      state.running = running
      refresh()
    }).pipe(Effect.uninterruptible, starting.withPermit),
    async *changes(signal) {
      const current = Stream.sync((): SessionsChange => ({version: state.version}))
      const feed = Stream.unwrap(
        Effect.map(PubSub.subscribe(indexedChanges), (subscription) =>
          Stream.concat(current, Stream.fromSubscription(subscription)),
        ),
      )
      yield* Stream.toAsyncIterable(Stream.interruptWhen(feed, aborted(signal)))
    },
    pages: Effect.fn('core.sessions.searchPages')(function* (term: string, page: HarnessListPage, everywhere: boolean) {
      const running = state.running
      if (running === null)
        return indexed.map(({harness}) => ({harnessKind: harness.id, page: {sessions: [], next: null}}))
      if (everywhere) yield* widenEverywhere(running)
      refresh()
      const found = yield* searchHits(running, term, page.after, page.limit, everywhere)
      const paged = pageAfter(found, page, (hit) => ({
        updatedAt: hit.meta.updatedAt,
        id: hit.meta.id,
      }))
      return indexed.map(({harness}) => {
        const hits = paged.items.filter((hit) => hit.harnessKind === harness.id)
        return {
          harnessKind: harness.id,
          page: {sessions: hits.map((hit) => hit.meta), next: paged.next},
          found: new Map(hits.map((hit) => [hit.meta.id, hit.found])),
        }
      })
    }),
    retitle: Effect.fn('core.sessions.retitle')(function* (
      harnessKind: string,
      nativeId: HarnessSessionId,
      title: string,
    ) {
      const running = state.running
      if (!running) return
      yield* Effect.tryPromise({
        try: (signal) =>
          running.index.rename({id: formatDocumentId(harnessKind, nativeId), title}, indexOptions(running, signal)),
        catch: (cause) => catalogError(cause) ?? engineErrors.SESSION_RENAME_FAILED(causeFrom(cause)),
      }).pipe(running.writes.withPermit)
    }),
    cover(cwd) {
      if (folderScoped(cwd)) return
      state.scopes.push({cwd})
      refresh()
    },
  }
})

function indexOptions(running: Running, signal: AbortSignal) {
  return {signal: AbortSignal.any([running.stopped.signal, signal])}
}

function indexFailed(step: string) {
  return (cause: unknown) => catalogError(cause) ?? engineRuntimeErrors.SEARCH_INDEX_FAILED({step, ...causeFrom(cause)})
}

const startIndex = Effect.fn('core.sessions.startIndex')(function* (
  runtime: EngineRuntime,
  exited: (worker: Worker) => void,
) {
  const failed = indexFailed('start the search worker')
  const channel = yield* Effect.acquireRelease(Effect.try({try: () => new MessageChannel(), catch: failed}), (ports) =>
    Effect.sync(() => {
      ports.port1.close()
      ports.port2.close()
    }),
  )
  const stopped = new AbortController()
  const worker = yield* Effect.acquireRelease(
    Effect.try({
      try: () => new Worker(workerUrl(), {workerData: {port: channel.port2}, transferList: [channel.port2]}),
      catch: failed,
    }),
    (child) =>
      Effect.gen(function* () {
        stopped.abort()
        if (child.threadId === -1) return
        yield* Effect.tryPromise({
          try: () => child.terminate(),
          catch: (cause) => engineRuntimeErrors.SEARCH_WORKER_STOP_FAILED(causeFrom(cause)),
        }).pipe(Effect.catch((cause) => Log.error('[core] stopping the search worker failed', {cause})))
      }),
  )
  return yield* Effect.try({
    try: (): Running => {
      worker.on('error', (cause) =>
        runtime.forkUnit('sessions.index', Log.error('[core] the session search index worker failed', {cause})),
      )
      worker.once('exit', () => {
        stopped.abort()
        exited(worker)
      })
      worker.unref()
      channel.port1.unref()
      const index: SearchIndex = createORPCClient(new RPCLink({port: channel.port1}))
      channel.port1.start()
      return {index, worker, stopped, titled: new Set(), writes: Semaphore.makeUnsafe(1)}
    },
    catch: failed,
  })
})

function workerUrl(): URL {
  return new URL(`./search-index-worker${extname(fileURLToPath(import.meta.url))}`, import.meta.url)
}

function unreadNow(entry: Listed): boolean {
  const current = entry.current
  if (current === undefined || !current.read) return true
  if (current.readUpdatedAt === entry.meta.updatedAt) return false
  return Date.now() - current.readAt >= LIVE_REINDEX_MS
}

function resolveFolder(cwd: string) {
  return Effect.flatMap(FileSystem.FileSystem, (fs) =>
    fs.realPath(resolve(cwd)).pipe(
      Effect.catchIf(
        (error) => error.reason._tag === 'NotFound',
        () => Effect.succeed(resolve(cwd)),
      ),
      Effect.mapError(indexFailed('resolve a session folder')),
    ),
  )
}

function keepUnscoped<Item extends {cwd: string}>(
  items: Item[],
  scoped: Effect.Effect<string[], EvlogError>,
  known: Record<string, string>,
) {
  return Effect.gen(function* () {
    const missing = difference(uniq(items.map((item) => item.cwd)), Object.keys(known))
    const folders = {
      ...known,
      ...zipObject(missing, yield* Effect.forEach(missing, resolveFolder, {concurrency: 8})),
    }
    const excluded = yield* scoped
    return {kept: items.filter((item) => !excluded.includes(folders[item.cwd] ?? resolve(item.cwd))), folders}
  })
}

const listedSessions = Effect.fn('core.sessions.listForIndex')(function* (
  history: HarnessHistory,
  scope: HarnessListScope,
) {
  const collected: HarnessSessionMeta[] = []
  let after: HarnessListCursor | null = null
  do {
    const listed: HarnessSessionPage = yield* historyOperations(history).list(scope, {after, limit: REFRESH_PAGE})
    collected.push(...listed.sessions)
    after = listed.next
  } while (after !== null)
  return collected
})

type TitledThreads = {harnessKind: string; metas: HarnessSessionMeta[]}

const rowTitles = Effect.fn('core.sessions.rowTitles')(function* (db: ConcivDb, threads: TitledThreads) {
  const rows = yield* db
    .select({nativeId: sessionHarnesses.harnessSessionId, title: sessions.title})
    .from(sessionHarnesses)
    .innerJoin(sessions, eq(sessions.id, sessionHarnesses.sessionId))
    .where(
      and(
        eq(sessionHarnesses.harnessKind, threads.harnessKind),
        isNotNull(sessions.title),
        inArray(
          sessionHarnesses.harnessSessionId,
          threads.metas.map((meta) => meta.id),
        ),
      ),
    )
    .pipe(
      Effect.mapError(
        (cause) =>
          catalogError(cause) ??
          engineErrors.SESSION_READ_FAILED({step: 'read indexed session titles', ...causeFrom(cause)}),
      ),
    )
  return new Map(rows.flatMap((row) => (row.title === null ? [] : [[row.nativeId, row.title]])))
})

function sameListing(current: IndexState | undefined, entry: Listed): boolean {
  return (
    current !== undefined &&
    current.cwd === entry.cwd &&
    current.updatedAt === entry.meta.updatedAt &&
    current.title === entry.title &&
    current.sizeBytes === entry.meta.sizeBytes
  )
}

function buildListing(entry: Listed): Listing {
  return {
    id: formatDocumentId(entry.source.harness.id, entry.meta.id),
    harness: entry.source.harness.id,
    cwd: entry.cwd,
    title: entry.title,
    updatedAt: entry.meta.updatedAt,
    sizeBytes: entry.meta.sizeBytes,
  }
}

function readText(messages: ChatMessage[]): string {
  return messages
    .flatMap((message) => message.parts.flatMap((part) => (part.type === 'text' ? [part.content] : [])))
    .join('\n')
}

function typoTolerance(term: string): number {
  const words = term.split(/\s+/).filter((word) => word !== '')
  return words.every((word) => word.length >= TYPO_MIN_LENGTH) ? 1 : 0
}

function formatDocumentId(harnessKind: string, nativeId: string): string {
  return `${harnessKind}:${nativeId}`
}
