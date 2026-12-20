import {desc, eq} from 'drizzle-orm'
import {Deferred, Effect, HashMap, Layer, Option, Ref, Semaphore, Stream, SubscriptionRef} from 'effect'
import type {BrowserTabId} from '@conciv/types/chat-types'
import type {BrowserTab, BrowserTabActing} from '@conciv/protocol/schema/browser-tab'
import * as BrowserTabEvent from '@conciv/protocol/schema/browser-tab-event'
import * as Bus from '@conciv/backend-app-api/core/bus'
import * as Database from '@conciv/backend-app-api/core/database/database'
import {Service, type ActingCall, type Holder} from '@conciv/backend-app-api/core/tab'
import {tabErrors} from '@conciv/errors'
import {TabTable} from '@conciv/backend-app-api/core/tab/sql'
import {Log} from '@internal/log'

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

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const lock = yield* Semaphore.make(1)
    const live = yield* Ref.make(HashMap.empty<BrowserTabId, Holder>())
    const version = yield* SubscriptionRef.make(0)
    const running = yield* SubscriptionRef.make<ReadonlyArray<ActingCall>>([])

    const close = (tabId: BrowserTabId) => bus.publish(BrowserTabEvent.Closed, {tabId})

    const closeAll = (entries: HashMap.HashMap<BrowserTabId, Holder>) =>
      Effect.forEach(
        entries,
        ([tabId]) =>
          close(tabId).pipe(
            Effect.catchCause((cause) => Log.warn('a browser tab could not be closed', {tabId, cause})),
          ),
        {discard: true},
      )

    const stale = yield* db
      .select({id: TabTable.id})
      .from(TabTable)
      .where(eq(TabTable.open, true))
      .all()
      .pipe(Effect.orDie)
    yield* Effect.forEach(stale, (row) => close(row.id), {discard: true})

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
      show: Effect.fn('Tab.show')(function* (tab, released) {
        const holder: Holder = {tab: tab.id}
        const taken = yield* Effect.acquireRelease(
          lock.withPermit(
            Effect.gen(function* () {
              if (yield* Deferred.isDone(released)) return false
              yield* bus.publish(BrowserTabEvent.Opened, {tabId: tab.id, tab})
              yield* Ref.update(live, HashMap.set(tab.id, holder))
              return true
            }),
          ),
          (held) =>
            held
              ? lock.withPermit(
                  Effect.gen(function* () {
                    const current = HashMap.get(yield* Ref.get(live), tab.id)
                    if (Option.isNone(current) || current.value !== holder) return
                    yield* close(tab.id)
                    yield* Ref.update(live, HashMap.remove(tab.id))
                  }),
                )
              : Effect.void,
        )
        return taken ? holder : null
      }),
      update: Effect.fn('Tab.update')(function* (tab, holder) {
        yield* lock.withPermit(
          Effect.gen(function* () {
            const current = HashMap.get(yield* Ref.get(live), tab.id)
            if (Option.isNone(current) || current.value !== holder) return yield* Effect.fail(tabErrors.NOT_OPEN())
            yield* bus.publish(BrowserTabEvent.Updated, {tabId: tab.id, tab})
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
      act: (call) =>
        Effect.acquireRelease(
          SubscriptionRef.update(running, (calls) => [...calls, call]),
          () => SubscriptionRef.update(running, (calls) => calls.filter((open) => open.callId !== call.callId)),
        ).pipe(Effect.asVoid),
      acting: (tabId) =>
        SubscriptionRef.changes(running).pipe(
          Stream.map((calls) => {
            const seen = new Set<string>()
            return calls.flatMap((call): BrowserTabActing[] => {
              if (call.tabId !== tabId || seen.has(call.sessionId)) return []
              seen.add(call.sessionId)
              return [{sessionId: call.sessionId, client: call.client}]
            })
          }),
          Stream.changes,
        ),
      changes: SubscriptionRef.changes(version).pipe(Stream.map((current) => ({version: current}))),
    })
  }),
)
