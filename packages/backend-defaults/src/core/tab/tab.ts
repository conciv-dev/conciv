import {desc, eq} from 'drizzle-orm'
import {Deferred, Effect, HashMap, Layer, Option, Ref, Semaphore, Stream, SubscriptionRef} from 'effect'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type {BrowserTab, BrowserTabOpen} from '@conciv/protocol/schema/browser-tab'
import * as BrowserTabEvent from '@conciv/protocol/schema/browser-tab-event'
import * as Bus from '@conciv/backend-app-api/core/bus'
import * as Database from '@conciv/backend-app-api/core/database/database'
import {Service, type Outcome} from '@conciv/backend-app-api/core/tab'
import {tabErrors} from '@conciv/errors'
import {TabTable} from '@conciv/backend-app-api/core/tab/sql'
import {Log} from '@internal/log'

type Live = {
  readonly connectionId: string
  readonly closed: Deferred.Deferred<Outcome>
}

type Row = typeof TabTable.$inferSelect

function readTab(row: Row, focusedTabId: BrowserTabId | null): BrowserTab {
  return {id: row.id, url: row.url, title: row.title, focused: row.id === focusedTabId, visible: row.visible}
}

function byLastFocused(left: Row, right: Row) {
  return (right.focused_at ?? -1) - (left.focused_at ?? -1)
}

function byServing(left: Row, right: Row) {
  return Number(right.visible) - Number(left.visible) || byLastFocused(left, right)
}

function readFocusedTabId(rows: readonly Row[]): BrowserTabId | null {
  const [last] = rows.toSorted(byLastFocused)
  return last === undefined || last.focused_at === null ? null : last.id
}

function isOwner(entry: Option.Option<Live>, input: BrowserTabOpen) {
  return Option.isSome(entry) && entry.value.connectionId === input.connectionId
}

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const lock = yield* Semaphore.make(1)
    const live = yield* Ref.make(HashMap.empty<BrowserTabId, Live>())
    const version = yield* SubscriptionRef.make(0)

    const close = (tabId: BrowserTabId, entry: Pick<Live, 'connectionId'>) =>
      bus.publish(BrowserTabEvent.Closed, {tabId, connectionId: entry.connectionId})

    const closeAll = (entries: HashMap.HashMap<BrowserTabId, Live>) =>
      Effect.forEach(
        entries,
        ([tabId, entry]) =>
          close(tabId, entry).pipe(
            Effect.catchCause((cause) => Log.warn('a browser tab could not be closed', {tabId, cause})),
            Effect.andThen(Deferred.succeed(entry.closed, 'closed')),
          ),
        {discard: true},
      )

    const stale = yield* db
      .select({id: TabTable.id, connectionId: TabTable.connection_id})
      .from(TabTable)
      .where(eq(TabTable.open, true))
      .all()
      .pipe(Effect.orDie)
    yield* Effect.forEach(stale, (row) => close(row.id, row), {discard: true})

    yield* bus.subscribe([BrowserTabEvent.Opened, BrowserTabEvent.Updated, BrowserTabEvent.Closed]).pipe(
      Stream.runForEach(() => SubscriptionRef.update(version, (current) => current + 1)),
      Effect.forkScoped({startImmediately: true}),
    )

    yield* Effect.addFinalizer(() =>
      lock.withPermit(
        Effect.gen(function* () {
          const entries = yield* Ref.getAndSet(live, HashMap.empty())
          yield* closeAll(entries)
        }),
      ),
    )

    const list = Effect.fn('Tab.list')(function* () {
      const rows = yield* db
        .select()
        .from(TabTable)
        .where(eq(TabTable.open, true))
        .orderBy(desc(TabTable.updated_at))
        .all()
        .pipe(Effect.orDie)
      const focusedTabId = readFocusedTabId(rows)
      return {tabs: rows.toSorted(byServing).map((row) => readTab(row, focusedTabId)), focusedTabId}
    })

    return Service.of({
      open: Effect.fn('Tab.open')(function* (input) {
        const entry: Live = {
          connectionId: input.connectionId,
          closed: yield* Deferred.make<Outcome>(),
        }
        yield* Effect.acquireRelease(
          lock.withPermit(
            Effect.gen(function* () {
              const previous = HashMap.get(yield* Ref.get(live), input.tab.id)
              yield* Ref.update(live, HashMap.set(input.tab.id, entry))
              yield* bus.publish(BrowserTabEvent.Opened, {
                tabId: input.tab.id,
                connectionId: input.connectionId,
                tab: input.tab,
              })
              if (Option.isSome(previous)) yield* Deferred.succeed(previous.value.closed, 'replaced')
            }),
          ),
          () =>
            lock.withPermit(
              Effect.gen(function* () {
                const current = HashMap.get(yield* Ref.get(live), input.tab.id)
                if (Option.isNone(current) || current.value !== entry) return
                yield* Ref.update(live, HashMap.remove(input.tab.id))
                yield* close(input.tab.id, entry)
              }),
            ),
        )
        return yield* Deferred.await(entry.closed)
      }),
      update: Effect.fn('Tab.update')(function* (input) {
        yield* lock.withPermit(
          Effect.gen(function* () {
            if (!isOwner(HashMap.get(yield* Ref.get(live), input.tab.id), input))
              return yield* Effect.fail(tabErrors.NOT_OPEN())
            yield* bus.publish(BrowserTabEvent.Updated, {tabId: input.tab.id, tab: input.tab})
          }),
        )
      }),
      list,
      byId: Effect.fn('Tab.byId')(function* (tabId) {
        const rows = yield* db.select().from(TabTable).where(eq(TabTable.open, true)).all().pipe(Effect.orDie)
        const row = rows.find((open) => open.id === tabId)
        if (row === undefined) return yield* Effect.fail(tabErrors.UNKNOWN({tabId}))
        return readTab(row, readFocusedTabId(rows))
      }),
      latest: Effect.fn('Tab.latest')(function* () {
        const rows = yield* db.select().from(TabTable).where(eq(TabTable.open, true)).all().pipe(Effect.orDie)
        const [serving] = rows.toSorted(byServing)
        if (serving === undefined) return yield* Effect.fail(tabErrors.NONE_OPEN())
        return readTab(serving, readFocusedTabId(rows))
      }),
      changes: SubscriptionRef.changes(version).pipe(Stream.map((current) => ({version: current}))),
    })
  }),
)
