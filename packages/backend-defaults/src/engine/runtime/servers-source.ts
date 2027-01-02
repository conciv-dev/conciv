import {basename} from 'node:path'
import {Conciv} from '@conciv/client'
import {Log} from '@internal/log/effect'
import {PluginHost} from '@conciv/backend-app-api'
import {homeDbReads} from '../lib/home-db-watch.js'
import {differenceBy, isEqual, memoize, uniqBy} from 'es-toolkit'
import {catalogError, causeFrom, engineErrors} from '@conciv/errors'
import {contextUnitRuntime, LogSettings, unit} from '@internal/log/server'
import {Context, Effect, Latch, Layer, Ref, Result, Schedule, Semaphore, Stream, Tracer} from 'effect'
import {type EngineConnection, engineTooOld, makeBrowserEngineConnection, makeEngineRpcClient} from '@conciv/client'
import {
  acquireHomeDb,
  type EngineRow,
  listEngines,
  type PreparedHome,
  prepareRegistry,
  probeEngines,
} from '@conciv/home'

const SERVER_HEALTH_POLL_MS = 10_000

const PROBE_MS = 300

type Servers = Context.Service.Shape<typeof PluginHost.ServersSource>

type ServerRef = NonNullable<ReturnType<Servers['get']>>

type Snapshot = {rows: ReadonlyArray<EngineRow>; reached: ReadonlyArray<string>}

type ServersSourceInput = {home: string; engineId: string}

type Connected = {client: ServerRef['client']; dispose: () => void}

const connectionKey = (row: EngineRow): string => `${row.apiBase} ${row.token}`

function connect(row: EngineRow, tooOld: (apiBase: string) => void): Connected {
  const {apiBase, token} = row
  const connection = makeBrowserEngineConnection(apiBase, {token})
  const link: EngineConnection['link'] = {
    call: (path, input, options) =>
      connection.link.call(path, input, options).catch((error: unknown) => {
        if (engineTooOld(error)) tooOld(apiBase)
        throw error
      }),
  }
  return {
    client: Conciv.make(
      makeEngineRpcClient(() => ({...connection, link})),
      {server: () => apiBase},
    ),
    dispose: connection.dispose,
  }
}

type HomeReach = {ok: true; home: PreparedHome} | {ok: false; error: Error}

const reachHome = Effect.fn('core.servers.reachHome')(function* (home: string): Effect.fn.Return<HomeReach> {
  const result = yield* Effect.result(prepareRegistry(home))
  if (Result.isSuccess(result)) return {ok: true, home: result.success}
  yield* Log.error('The server registry could not be prepared.', {home, cause: result.failure})
  return {ok: false, error: result.failure}
})

const listedRows = Effect.fn('core.servers.rows')(function* (reach: HomeReach) {
  const failed = (cause: unknown) => catalogError(cause) ?? engineErrors.HOME_REGISTRY_FAILED(causeFrom(cause))
  if (!reach.ok) return yield* Effect.fail(failed(reach.error))
  const db = yield* acquireHomeDb(reach.home)
  return yield* Effect.try({try: () => listEngines(db), catch: failed})
}, Effect.scoped)

const checked = Effect.fn('core.servers.check')(function* (home: string, reach: HomeReach) {
  const engines = yield* probeEngines(home, {timeoutMs: PROBE_MS})
  return {rows: yield* listedRows(reach), reached: engines.live.map((row) => row.id)}
})

function watchHome(home: string, reach: () => HomeReach, refresh: Effect.Effect<void>) {
  return homeDbReads(
    home,
    Effect.suspend(() => listedRows(reach())),
  ).pipe(
    Stream.runForEach(() => refresh),
    Effect.catch((cause) => Log.error('[core] the conciv home folder could not be watched', {home, cause})),
  )
}

function makeServerRef(
  first: EngineRow,
  current: () => Snapshot,
  engineId: string,
  clientAt: (row: EngineRow) => Connected,
  incompatible: () => ReadonlyArray<EngineRow>,
): ServerRef {
  const row = (): EngineRow => current().rows.find((candidate) => candidate.id === first.id) ?? first
  return {
    id: first.id,
    get name() {
      return basename(row().root)
    },
    get url() {
      return row().apiBase
    },
    get client() {
      return clientAt(row()).client
    },
    local: true,
    builtin: first.id === engineId,
    get compatible() {
      return !incompatible().some((marked) => isEqual(marked, row()))
    },
    get connected() {
      return current().reached.includes(first.id)
    },
  }
}

export function provideServersSource(input: ServersSourceInput) {
  return Layer.effect(
    PluginHost.ServersSource,
    Effect.gen(function* () {
      let reach = yield* reachHome(input.home)
      const snapshot = yield* Ref.make<Snapshot>({rows: [], reached: []})
      const read = yield* Latch.make()
      const serial = yield* Semaphore.make(1)
      const current = (): Snapshot => Ref.getUnsafe(snapshot)
      const incompatible = yield* Ref.make<ReadonlyArray<EngineRow>>([])
      const logSettings = yield* LogSettings.Service
      const units = contextUnitRuntime(yield* Effect.context<LogSettings.Interface>())
      const markTooOld = (apiBase: string): void =>
        units.runSyncInCurrentUnit(
          Ref.update(incompatible, (marked) =>
            uniqBy([...current().rows.filter((row) => row.apiBase === apiBase), ...marked], (row) => row.id),
          ),
        )
      const clients = new Map<string, Connected>()
      const clientAt = memoize((row: EngineRow) => connect(row, markTooOld), {
        getCacheKey: connectionKey,
        cache: clients,
      })
      const retire = (before: Snapshot, next: Snapshot): void => {
        differenceBy(before.rows, next.rows, connectionKey).forEach((row) => {
          clients.get(connectionKey(row))?.dispose()
          clients.delete(connectionKey(row))
        })
      }
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          clients.forEach((connection) => connection.dispose())
          clients.clear()
        }),
      )
      const refresh = Effect.gen(function* () {
        if (!reach.ok) reach = yield* reachHome(input.home)
        return yield* checked(input.home, reach)
      }).pipe(
        Effect.flatMap((next) => Ref.getAndSet(snapshot, next).pipe(Effect.map((before) => retire(before, next)))),
        Effect.catch((error) =>
          Log.error('[core] the conciv engines could not be listed', {home: input.home, cause: error}),
        ),
        Semaphore.withPermit(serial),
        unit('servers.refresh'),
        Effect.provideService(LogSettings.Service, logSettings),
      )
      const pollHealth = refresh.pipe(Effect.schedule(Schedule.spaced(SERVER_HEALTH_POLL_MS)))
      yield* read.await.pipe(
        Effect.andThen(
          Effect.all([watchHome(input.home, () => reach, refresh), pollHealth], {
            concurrency: 'unbounded',
            discard: true,
          }),
        ),
        Effect.updateContext((context: Context.Context<never>) => Context.omit(Tracer.ParentSpan)(context)),
        Effect.forkScoped,
      )
      const listed = (): ReadonlyArray<EngineRow> => {
        Latch.openUnsafe(read)
        return units.runSyncInCurrentUnit(listedRows(reach))
      }
      const serverRef = memoize(
        (first: EngineRow) =>
          makeServerRef(first, current, input.engineId, clientAt, () => Ref.getUnsafe(incompatible)),
        {getCacheKey: (row) => row.id},
      )
      return PluginHost.ServersSource.of({
        list: () => listed().map((row) => row.id),
        get: (id) => {
          const found = listed().find((row) => row.id === id)
          return found === undefined ? undefined : serverRef(found)
        },
      })
    }),
  )
}
