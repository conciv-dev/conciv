import {access, readFile} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
import {dirname} from 'node:path'
import {promisify} from 'node:util'
import {and, eq, inArray, lt} from 'drizzle-orm'
import {Clock, Effect, Result} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import {
  DORMANT,
  LIVE,
  type CheckoutPlace,
  type CheckoutState,
  type CheckoutTree,
  type MeasuredAgainst,
} from '../model/checkout.js'
import type {SettledBy} from '../model/code.js'
import type {ChosenStrategies} from '../model/run.js'
import type {StoreDatabase} from './mapping-store.js'
import {checkouts} from './store-schema.js'

const run = promisify(execFile)

const GIT_BUFFER = 1024 * 1024

const NO_CHECKOUTS = 0

const NOT_A_CHECKOUT = 'the directory the engine was started in is not inside a git work tree'

const git = (cwd: string, args: readonly string[]): Effect.Effect<string, DesignError> =>
  Effect.tryPromise({
    try: () => run('git', [...args], {cwd, maxBuffer: GIT_BUFFER}),
    catch: (cause) => designErrors.STORE({detail: cause instanceof Error ? cause.message : String(cause)}),
  }).pipe(Effect.map(({stdout}) => stdout.trim()))

const asked = <Value>(reading: Effect.Effect<Value, DesignError>): Effect.Effect<Value | null> =>
  Effect.map(Effect.result(reading), (held) => (Result.isFailure(held) ? null : held.success))

const DETACHED = 'HEAD'

export const readCheckoutTree = (path: string): Effect.Effect<CheckoutTree> =>
  Effect.gen(function* readTree() {
    const head = yield* asked(git(path, ['rev-parse', 'HEAD']))
    if (head === null) return {state: 'unread', why: NOT_A_CHECKOUT} satisfies CheckoutTree
    const named = yield* asked(git(path, ['rev-parse', '--abbrev-ref', 'HEAD']))
    const status = yield* Effect.result(git(path, ['status', '--porcelain=v1', '--untracked-files=no']))
    if (Result.isFailure(status))
      return {state: 'unread', why: `git said what HEAD is but not what changed: ${status.failure.message}`}
    return {
      state: 'read',
      branch: named === null || named === DETACHED ? null : named,
      head,
      dirty: status.success !== '',
    } satisfies CheckoutTree
  })

const readParent = (db: StoreDatabase, path: string): Effect.Effect<string | null> =>
  Effect.gen(function* parent() {
    const common = yield* asked(git(path, ['rev-parse', '--path-format=absolute', '--git-common-dir']))
    if (common === null) return null
    const main = dirname(common)
    if (main === path) return null
    const found = yield* asked(
      db
        .select({id: checkouts.id})
        .from(checkouts)
        .where(eq(checkouts.path, main))
        .limit(1)
        .pipe(Effect.mapError((cause) => designErrors.STORE({detail: cause.message}))),
    )
    return found?.[0]?.id ?? null
  })

export const keepCheckout = (input: {
  readonly db: StoreDatabase
  readonly path: string
}): Effect.Effect<CheckoutPlace, DesignError> =>
  Effect.gen(function* keep() {
    const {db, path} = input
    const at = yield* Clock.currentTimeMillis
    const held = yield* db
      .select()
      .from(checkouts)
      .where(eq(checkouts.path, path))
      .limit(1)
      .pipe(Effect.mapError((cause) => designErrors.STORE({detail: cause.message})))
    const repo = yield* asked(git(path, ['rev-parse', '--show-toplevel']))
    const row = held[0]
    if (row !== undefined) {
      yield* db
        .update(checkouts)
        .set({lastSeen: at, repo, state: LIVE})
        .where(eq(checkouts.id, row.id))
        .pipe(
          Effect.asVoid,
          Effect.mapError((cause) => designErrors.STORE({detail: cause.message})),
        )
      return {id: row.id, path, repo, parent: row.parent}
    }
    const parent = yield* readParent(db, path)
    const minted: CheckoutPlace = {id: randomUUID(), path, repo, parent}
    yield* db
      .insert(checkouts)
      .values({...minted, created: at, lastSeen: at, state: LIVE})
      .pipe(
        Effect.asVoid,
        Effect.mapError((cause) => designErrors.STORE({detail: cause.message})),
      )
    return minted
  })

export const treeValues = (tree: CheckoutTree) =>
  tree.state === 'read'
    ? {branch: tree.branch, head: tree.head, dirty: tree.dirty, treeUnread: null}
    : {branch: null, head: null, dirty: null, treeUnread: tree.why}

export const measuredAgainst = (row: {
  readonly id: number
  readonly checkout: string | null
  readonly branch: string | null
  readonly head: string | null
  readonly dirty: boolean | null
  readonly treeUnread: string | null
  readonly designHash: string
  readonly pageHash: string
  readonly strategies: ChosenStrategies
  readonly tolerances: string
}): MeasuredAgainst => ({
  revision: String(row.id),
  checkout: row.checkout,
  branch: row.branch,
  head: row.head,
  dirty: row.dirty,
  treeUnread: row.treeUnread,
  strategies: row.strategies,
  tolerances: row.tolerances,
  designHash: row.designHash,
  pageHash: row.pageHash,
})

const stillThere = (path: string): Effect.Effect<boolean> =>
  Effect.tryPromise({try: () => access(path), catch: (cause) => cause}).pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false),
  )

export const markDormantCheckouts = (input: {
  readonly db: StoreDatabase
  readonly before: number
  readonly plan: boolean
}): Effect.Effect<readonly string[], DesignError> =>
  Effect.gen(function* dormant() {
    const {db} = input
    const live = yield* db
      .select({id: checkouts.id, path: checkouts.path})
      .from(checkouts)
      .where(and(eq(checkouts.state, LIVE), lt(checkouts.lastSeen, input.before)))
      .pipe(Effect.mapError((cause) => designErrors.STORE({detail: cause.message})))
    const gone: string[] = []
    for (const place of live) {
      const there = yield* stillThere(place.path)
      if (!there) gone.push(place.id)
    }
    if (!input.plan && gone.length > NO_CHECKOUTS)
      yield* db
        .update(checkouts)
        .set({state: DORMANT satisfies CheckoutState})
        .where(inArray(checkouts.id, gone))
        .pipe(
          Effect.asVoid,
          Effect.mapError((cause) => designErrors.STORE({detail: cause.message})),
        )
    return gone
  })

const SELF = '@conciv/plugin-design-experimental/package.json'

const OwnPackageSchema = z.object({version: z.string().min(1)})

const readOwnPackage = (): Effect.Effect<{readonly root: string; readonly version: string}, DesignError> =>
  Effect.tryPromise({
    try: async () => {
      const manifest = createRequire(import.meta.url).resolve(SELF)
      const {version} = OwnPackageSchema.parse(JSON.parse(await readFile(manifest, 'utf8')))
      return {root: dirname(manifest), version}
    },
    catch: (cause) =>
      designErrors.STORE({
        detail: `this plugin could not read its own package: ${cause instanceof Error ? cause.message : String(cause)}`,
      }),
  })

const INSTALLED_COPY =
  'no commit in the repository this plugin sits in names its own files, so this is an installed copy and its version is the whole of what names its code'

export const readSettledBy = (): Effect.Effect<SettledBy> =>
  Effect.gen(function* readCode() {
    const own = yield* Effect.result(readOwnPackage())
    if (Result.isFailure(own)) return {version: null, commit: null, dirty: null, unread: own.failure.message}
    const {root, version} = own.success
    const named = yield* Effect.result(git(root, ['log', '-1', '--format=%H', '--', root]))
    if (Result.isFailure(named))
      return {
        version,
        commit: null,
        dirty: null,
        unread: `git named no commit for this plugin's own files: ${named.failure.message}`,
      }
    if (named.success === '') return {version, commit: null, dirty: null, unread: INSTALLED_COPY}
    const changed = yield* Effect.result(git(root, ['status', '--porcelain=v1', '--untracked-files=no', '--', root]))
    if (Result.isFailure(changed))
      return {
        version,
        commit: named.success,
        dirty: null,
        unread: `git named the commit this plugin's files were last changed in but not what changed since: ${changed.failure.message}`,
      }
    return {version, commit: named.success, dirty: changed.success !== '', unread: null}
  })
