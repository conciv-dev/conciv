import {and, desc, eq, getTableColumns, isNull} from 'drizzle-orm'
import {Deferred, Effect, HashMap, Layer, Option, Ref, Semaphore, Stream, SubscriptionRef} from 'effect'
import type {EvlogError} from 'evlog'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import * as SessionEvent from '@conciv/protocol/schema/session-event'
import * as BrowserTabEvent from '@conciv/protocol/schema/browser-tab-event'
import * as Bus from '@conciv/backend-app-api/core/bus'
import * as Database from '@conciv/backend-app-api/core/database/database'
import * as Location from '@conciv/backend-app-api/core/location'
import * as Session from '@conciv/backend-app-api/core/session'
import {Service, type Outcome} from '@conciv/backend-app-api/core/tab'
import {sessionErrors, tabErrors} from '@conciv/errors'
import {TabSessionTable, TabTable} from '@conciv/backend-app-api/core/tab/sql'
import {Log} from '@internal/log'
import {eachInUnit, LogSettings} from '@internal/log/server'

type Live = {
  readonly sessionIds: readonly SessionId[]
  readonly connectionId: string
  readonly tab: BrowserTab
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

function isSessionMissing(error: EvlogError) {
  return error.code === sessionErrors.NOT_FOUND.code
}

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const location = yield* Location.Service
    const sessions = yield* Session.Service
    const lock = yield* Semaphore.make(1)
    const live = yield* Ref.make(HashMap.empty<BrowserTabId, Live>())
    const version = yield* SubscriptionRef.make(0)

    const close = (tabId: BrowserTabId, entry: Pick<Live, 'connectionId'>) =>
      bus.publish(BrowserTabEvent.Closed, {tabId, connectionId: entry.connectionId})

    const assertHeld = (sessionIds: readonly SessionId[]) =>
      Effect.forEach(
        sessionIds,
        (sessionId) =>
          Effect.gen(function* () {
            const session = yield* sessions
              .get(sessionId, {includeDeleted: true})
              .pipe(Effect.catchIf(isSessionMissing, () => Effect.succeed(undefined)))
            if (session?.time.deleted !== undefined)
              return yield* Effect.fail(sessionErrors.NOT_FOUND({sessionId, internal: {sessionId}}))
            if ((session?.location.directory ?? location.directory) !== location.directory)
              return yield* Effect.fail(tabErrors.OTHER_LOCATION())
          }),
        {discard: true},
      )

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

    const releaseSession = (sessionId: SessionId) =>
      lock.withPermit(
        Effect.gen(function* () {
          const holding = HashMap.filter(yield* Ref.get(live), (entry) => entry.sessionIds.includes(sessionId))
          yield* Effect.forEach(
            holding,
            ([tabId, entry]) => {
              const released: Live = {...entry, sessionIds: entry.sessionIds.filter((held) => held !== sessionId)}
              return Ref.update(live, HashMap.set(tabId, released)).pipe(
                Effect.andThen(
                  bus.publish(BrowserTabEvent.Updated, {sessionIDs: released.sessionIds, tabId, tab: entry.tab}),
                ),
              )
            },
            {discard: true},
          )
        }),
      )

    const logSettings = yield* LogSettings.Service
    yield* eachInUnit(
      (event) => `tabs.${event.type}`,
      bus.subscribe(SessionEvent.Deleted),
      (event) => releaseSession(event.data.sessionID),
    ).pipe(Effect.provideService(LogSettings.Service, logSettings), Effect.forkScoped({startImmediately: true}))

    yield* bus
      .subscribe([BrowserTabEvent.Opened, BrowserTabEvent.Updated, BrowserTabEvent.Closed, SessionEvent.Deleted])
      .pipe(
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

    const list = Effect.fn('Tab.list')(function* (sessionId: SessionId | undefined) {
      const rows = yield* db
        .select(getTableColumns(TabTable))
        .from(TabTable)
        .leftJoin(
          TabSessionTable,
          and(
            eq(TabSessionTable.tab_id, TabTable.id),
            sessionId === undefined ? undefined : eq(TabSessionTable.session_id, sessionId),
          ),
        )
        .where(
          and(
            sessionId === undefined ? isNull(TabSessionTable.tab_id) : eq(TabSessionTable.session_id, sessionId),
            eq(TabTable.open, true),
          ),
        )
        .orderBy(desc(TabTable.updated_at))
        .all()
        .pipe(Effect.orDie)
      const [last] = rows.toSorted(byLastFocused)
      const focusedTabId = last === undefined || last.focused_at === null ? null : last.id
      return {tabs: rows.toSorted(byServing).map((row) => readTab(row, focusedTabId)), focusedTabId}
    })

    return Service.of({
      open: Effect.fn('Tab.open')(function* (input) {
        const entry: Live = {
          sessionIds: input.sessionIds,
          connectionId: input.connectionId,
          tab: input.tab,
          closed: yield* Deferred.make<Outcome>(),
        }
        yield* Effect.acquireRelease(
          lock.withPermit(
            Effect.gen(function* () {
              yield* assertHeld(input.sessionIds)
              const previous = HashMap.get(yield* Ref.get(live), input.tab.id)
              yield* Ref.update(live, HashMap.set(input.tab.id, entry))
              yield* bus.publish(BrowserTabEvent.Opened, {
                sessionIDs: input.sessionIds,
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
            const entry = HashMap.get(yield* Ref.get(live), input.tab.id)
            if (Option.isNone(entry) || entry.value.connectionId !== input.connectionId)
              return yield* Effect.fail(tabErrors.NOT_OPEN())
            yield* assertHeld(input.sessionIds)
            const held: Live = {...entry.value, sessionIds: input.sessionIds, tab: input.tab}
            yield* Ref.update(live, HashMap.set(input.tab.id, held))
            yield* bus.publish(BrowserTabEvent.Updated, {
              sessionIDs: input.sessionIds,
              tabId: input.tab.id,
              tab: input.tab,
            })
          }),
        )
      }),
      list,
      resolve: Effect.fn('Tab.resolve')(function* (sessionId, tabId) {
        const {tabs} = yield* list(sessionId)
        const chosen = tabId === undefined ? tabs[0] : tabs.find((tab) => tab.id === tabId)
        if (chosen === undefined) {
          const refused = tabId === undefined || tabs.length === 0 ? tabErrors.NONE_OPEN() : tabErrors.UNKNOWN({tabId})
          yield* Log.info('Browser tab refused', {sessionId, tabId: tabId ?? null, reason: refused.code})
          return yield* Effect.fail(refused)
        }
        yield* Log.debug('Browser tab resolved', {
          sessionId,
          tabId: chosen.id,
          reason: tabId === undefined ? 'first listed' : 'named',
        })
        return chosen
      }),
      byId: Effect.fn('Tab.byId')(function* (tabId) {
        const [row] = yield* db
          .select()
          .from(TabTable)
          .where(and(eq(TabTable.id, tabId), eq(TabTable.open, true)))
          .all()
          .pipe(Effect.orDie)
        if (row === undefined) return yield* Effect.fail(tabErrors.UNKNOWN({tabId}))
        return readTab(row, row.focused_at === null ? null : row.id)
      }),
      latest: Effect.fn('Tab.latest')(function* () {
        const rows = yield* db.select().from(TabTable).where(eq(TabTable.open, true)).all().pipe(Effect.orDie)
        const [serving] = rows.toSorted(byServing)
        if (serving === undefined) return yield* Effect.fail(tabErrors.NONE_OPEN())
        return readTab(serving, serving.focused_at === null ? null : serving.id)
      }),
      sessions: Effect.fn('Tab.sessions')(function* () {
        const rows = yield* db
          .selectDistinct({sessionId: TabSessionTable.session_id})
          .from(TabSessionTable)
          .innerJoin(TabTable, eq(TabTable.id, TabSessionTable.tab_id))
          .where(eq(TabTable.open, true))
          .all()
          .pipe(Effect.orDie)
        return rows.map((row) => row.sessionId)
      }),
      changes: SubscriptionRef.changes(version).pipe(Stream.map((current) => ({version: current}))),
    })
  }),
)
