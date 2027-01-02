import {z} from 'zod'
import {join} from 'node:path'
import envPaths from 'env-paths'
import {EvlogError} from 'evlog'
import {Log} from '@internal/log/effect'
import {openMigratedDb} from './migrated-db.js'
import {Effect, FileSystem, Option} from 'effect'
import {openDatabase} from '../migration-lock.js'
import type {drizzle} from 'drizzle-orm/node-sqlite'
import {and, eq, isNull, max, sql} from 'drizzle-orm'
import {homeMigrations} from './home-migrations.gen.js'
import {migrateSync} from 'drizzle-orm/sqlite-core/async/session'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {catalogError, causeFrom, engineErrors, homeErrors} from '@conciv/errors'
import {engines, hubConnections as hubConnectionsTable, hubOperations, hubRevocations} from './home-schema.js'

const ConcivHomeSchema = z.string().min(1).optional().catch(undefined)
const IMMEDIATE: {behavior: 'immediate'} = {behavior: 'immediate'}

export type HomeDb = ReturnType<typeof drizzle>

export const HUB_PROTOCOL = 1

export type EngineRow = {
  id: string
  pid: number
  root: string
  apiBase: string
  token: string
  mcpUrl: string | null
  hubProtocol: number | null
}

export function concivHome(options: {homeDir?: string; env: NodeJS.ProcessEnv}): string {
  return options.homeDir ?? ConcivHomeSchema.parse(options.env['CONCIV_HOME']) ?? envPaths('conciv', {suffix: ''}).data
}

const PreparedHomeSchema = z.string().brand('PreparedHome')

export type PreparedHome = z.infer<typeof PreparedHomeSchema>

const HOME_FILES = ['home.db', 'home.lock']
const FILE_MODE = 0o600
const FOLDER_MODE = 0o700

const registryFailed = (cause: unknown) => catalogError(cause) ?? engineErrors.HOME_REGISTRY_FAILED(causeFrom(cause))

export const prepareRegistry = Effect.fn('core.home.prepare')(function* (home: string) {
  const fs = yield* FileSystem.FileSystem
  const stats = yield* fs.lstat(home).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === 'NotFound',
      () => Effect.succeed(null),
    ),
    Effect.mapError(registryFailed),
  )
  if (stats === null) {
    yield* fs.makeDirectory(home, {recursive: true, mode: FOLDER_MODE}).pipe(Effect.mapError(registryFailed))
  } else {
    if (stats.type === 'SymbolicLink') return yield* Effect.fail(homeFolderRefused(home, 'it is a symbolic link'))
    if (stats.type !== 'Directory') return yield* Effect.fail(homeFolderRefused(home, 'it is not a directory'))
    const uid = process.getuid?.()
    const owner = Option.getOrUndefined(stats.uid)
    if (uid !== undefined && owner !== uid)
      return yield* Effect.fail(homeFolderRefused(home, `it is owned by uid ${owner}`))
    yield* fs.chmod(home, FOLDER_MODE).pipe(Effect.mapError(registryFailed))
  }
  yield* Effect.forEach(
    HOME_FILES,
    (name) => {
      const path = join(home, name)
      return Effect.try({try: () => openDatabase(path).close(), catch: registryFailed}).pipe(
        Effect.andThen(fs.chmod(path, FILE_MODE).pipe(Effect.mapError(registryFailed))),
        Effect.uninterruptible,
      )
    },
    {concurrency: 'unbounded', discard: true},
  )
  return PreparedHomeSchema.parse(home)
}, Effect.provide(NodeFileSystem.layer))

export function prepareHome(home: string): Promise<PreparedHome> {
  return Effect.runPromise(prepareRegistry(home))
}

function migrateHome(home: PreparedHome) {
  return openMigratedDb({
    file: join(home, 'home.db'),
    lock: join(home, 'home.lock'),
    migrate: (db) => migrateSync(homeMigrations, db._.session),
  })
}

export function closeHomeDb(db: HomeDb): void {
  db.$client.close()
}

export function openHomeDb(home: PreparedHome): HomeDb {
  return Effect.runSync(migrateHome(home))
}

export function withHomeDb<T>(home: PreparedHome, run: (db: HomeDb) => T): T {
  return Effect.runSync(Effect.scoped(acquireHomeDb(home).pipe(Effect.map(run))))
}

export const acquireHomeDb = Effect.fn('core.home.acquire')(function* (home: PreparedHome) {
  return yield* Effect.acquireRelease(migrateHome(home), (db) =>
    Effect.try({try: () => closeHomeDb(db), catch: registryFailed}).pipe(
      Effect.catch((cause) => Log.error('The home registry could not close.', {home, cause})),
    ),
  )
})

export const openExistingHome = Effect.fn('core.home.openExisting')(function* (home: string) {
  const fs = yield* FileSystem.FileSystem
  const file = yield* fs.lstat(join(home, 'home.db')).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === 'NotFound',
      () => Effect.succeed(null),
    ),
    Effect.mapError(registryFailed),
  )
  if (file === null) return null
  return yield* acquireHomeDb(yield* prepareRegistry(home))
}, Effect.provide(NodeFileSystem.layer))

export const readHomeDb = Effect.fn('core.home.read')(function* <T>(home: string, read: (db: HomeDb) => T) {
  const db = yield* openExistingHome(home)
  if (db === null) return null
  return yield* Effect.try({try: () => read(db), catch: registryFailed})
}, Effect.scoped)

export function registerEngine(db: HomeDb, row: EngineRow): void {
  db.insert(engines).values(row).onConflictDoUpdate({target: engines.id, set: row}).run()
}

export function retireEngine(db: HomeDb, id: string, now: number): void {
  db.update(engines).set({deletedAt: now}).where(eq(engines.id, id)).run()
}

export function listEngines(db: HomeDb): EngineRow[] {
  return db
    .select({
      id: engines.id,
      pid: engines.pid,
      root: engines.root,
      apiBase: engines.apiBase,
      token: engines.token,
      mcpUrl: engines.mcpUrl,
      hubProtocol: engines.hubProtocol,
    })
    .from(engines)
    .where(isNull(engines.deletedAt))
    .orderBy(sql`rowid`)
    .all()
}

export type HubOperation = {harness: string; pid: number; childPid: number | null; startedAt: number}

export function recordHubConnection(
  db: HomeDb,
  harness: string,
  now: number,
  generation = Number.POSITIVE_INFINITY,
): boolean {
  return db.transaction((tx) => {
    if (currentGeneration(tx) > generation) return false
    tx.insert(hubConnectionsTable).values({harness, connectedAt: now}).onConflictDoNothing().run()
    return true
  }, IMMEDIATE)
}

export function removeHubConnection(db: HomeDb, harness: string): void {
  db.transaction((tx) => {
    tx.delete(hubConnectionsTable).where(eq(hubConnectionsTable.harness, harness)).run()
    tx.insert(hubRevocations).values({}).run()
  }, IMMEDIATE)
}

export function lastHubRevocation(db: HomeDb): number {
  return currentGeneration(db)
}

export function takeHubOperation(db: HomeDb, operation: HubOperation, stale: (held: HubOperation) => boolean): boolean {
  return db.transaction((tx) => {
    const held = tx.select().from(hubOperations).where(eq(hubOperations.harness, operation.harness)).get()
    if (held !== undefined && !stale(held)) return false
    tx.insert(hubOperations)
      .values(operation)
      .onConflictDoUpdate({
        target: hubOperations.harness,
        set: {pid: operation.pid, childPid: operation.childPid, startedAt: operation.startedAt},
      })
      .run()
    return true
  }, IMMEDIATE)
}

export function markHubOperationChild(db: HomeDb, operation: HubOperation, childPid: number): boolean {
  return Number(db.update(hubOperations).set({childPid}).where(sameOperation(operation)).run().changes) > 0
}

export function endHubOperation(db: HomeDb, operation: HubOperation): void {
  db.delete(hubOperations).where(sameOperation(operation)).run()
}

export function hubConnections(db: HomeDb): Array<{harness: string; connectedAt: number}> {
  return db
    .select({harness: hubConnectionsTable.harness, connectedAt: hubConnectionsTable.connectedAt})
    .from(hubConnectionsTable)
    .orderBy(hubConnectionsTable.harness)
    .all()
}

export function isHomeFolderRefused(error: unknown): error is EvlogError {
  return EvlogError.isEvlogError(error) && error.code === homeErrors.FOLDER_REFUSED.code
}

function homeFolderRefused(home: string, reason: string): EvlogError {
  return homeErrors.FOLDER_REFUSED({home, reason})
}

function currentGeneration(db: Pick<HomeDb, 'select'>): number {
  return (
    db
      .select({generation: max(hubRevocations.generation)})
      .from(hubRevocations)
      .get()?.generation ?? 0
  )
}

function sameOperation(operation: HubOperation) {
  return and(
    eq(hubOperations.harness, operation.harness),
    eq(hubOperations.pid, operation.pid),
    eq(hubOperations.startedAt, operation.startedAt),
  )
}
