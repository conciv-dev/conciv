import {and, eq} from 'drizzle-orm'
import {Effect, Layer} from 'effect'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import * as Database from '@conciv/backend-app-api/core/database/database'
import * as Bus from '@conciv/backend-app-api/core/bus'
import {TabSessionTable, TabTable} from '@conciv/backend-app-api/core/tab/sql'
import * as SessionEvent from '@conciv/protocol/schema/session-event'
import * as BrowserTabEvent from '@conciv/protocol/schema/browser-tab-event'

type State = {readonly url: string; readonly title: string; readonly focused: boolean; readonly visible: boolean}

type Held = {readonly tabId: BrowserTabId; readonly sessionIDs: readonly SessionId[]}

function readState(tab: State, created: number) {
  return {
    url: tab.url,
    title: tab.title,
    visible: tab.visible,
    updated_at: created,
    ...(tab.focused ? {focused_at: created} : {}),
  }
}

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const hold = (held: Held) =>
      db
        .delete(TabSessionTable)
        .where(eq(TabSessionTable.tab_id, held.tabId))
        .run()
        .pipe(
          Effect.andThen(
            held.sessionIDs.length === 0
              ? Effect.void
              : db
                  .insert(TabSessionTable)
                  .values(held.sessionIDs.map((sessionId) => ({tab_id: held.tabId, session_id: sessionId})))
                  .onConflictDoNothing()
                  .run(),
          ),
          Effect.orDie,
        )
    yield* bus.project(BrowserTabEvent.Opened, (event) => {
      const row = {connection_id: event.data.connectionId, open: true, ...readState(event.data.tab, event.created)}
      return db
        .insert(TabTable)
        .values({id: event.data.tabId, ...row})
        .onConflictDoUpdate({target: TabTable.id, set: row})
        .run()
        .pipe(Effect.orDie, Effect.andThen(hold(event.data)))
    })
    yield* bus.project(BrowserTabEvent.Updated, (event) =>
      db
        .update(TabTable)
        .set(readState(event.data.tab, event.created))
        .where(eq(TabTable.id, event.data.tabId))
        .run()
        .pipe(Effect.orDie, Effect.andThen(hold(event.data))),
    )
    yield* bus.project(BrowserTabEvent.Closed, (event) =>
      db
        .update(TabTable)
        .set({open: false, updated_at: event.created})
        .where(and(eq(TabTable.id, event.data.tabId), eq(TabTable.connection_id, event.data.connectionId)))
        .run()
        .pipe(Effect.orDie),
    )
    yield* bus.project(SessionEvent.Deleted, (event) =>
      db.delete(TabSessionTable).where(eq(TabSessionTable.session_id, event.data.sessionID)).run().pipe(Effect.orDie),
    )
  }),
)
