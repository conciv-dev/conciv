import {Log} from '@internal/log/effect'
import {Clock, Context, Effect, Layer} from 'effect'
import {BrowserTabId} from '@conciv/types/chat-types'
import type {Retention} from '@conciv/types/config-types'
import {forkRetentionCleanup} from '../../util/retention.js'
import {and, asc, count, eq, inArray, lt, max, sql} from 'drizzle-orm'
import {widgetHistory, widgetHistoryCommand} from '../../db/schema.js'
import * as Database from '@conciv/backend-app-api/core/database/database'
import {
  type WidgetHistoryAppend,
  WidgetHistoryAppendOutcome,
  type WidgetHistoryLog,
  type WidgetHistoryRead,
} from '@conciv/protocol/schema/browser-tab'

export const ROWS_PER_WIDGET = 200

export const COMMANDS_PER_TAB = 1000

export interface Interface {
  readonly read: (input: WidgetHistoryRead) => Effect.Effect<WidgetHistoryLog>
  readonly append: (input: WidgetHistoryAppend) => Effect.Effect<WidgetHistoryAppendOutcome>
}

export const Service = Context.Service<Interface>('@conciv/WidgetHistory')

export function ancestorTabs(tab: BrowserTabId): BrowserTabId[] {
  const segments = tab.split('.')
  return segments
    .slice(1)
    .map((_, depth) => BrowserTabId.parse(segments.slice(0, segments.length - 1 - depth).join('.')))
}

function rowKey(input: Pick<WidgetHistoryRead, 'widget' | 'tab'>) {
  return and(eq(widgetHistory.widget, input.widget), eq(widgetHistory.tab, input.tab))
}

function commandsKey(input: Pick<WidgetHistoryRead, 'widget' | 'tab'>) {
  return and(eq(widgetHistoryCommand.widget, input.widget), eq(widgetHistoryCommand.tab, input.tab))
}

export function layer(retention: Retention) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const db = (yield* Database.Service).db

      const read = (input: WidgetHistoryRead) =>
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((now) =>
            db.transaction((tx) =>
              Effect.gen(function* () {
                const claimed = yield* tx
                  .update(widgetHistory)
                  .set({writer: input.writer, seenAt: now})
                  .where(rowKey(input))
                  .returning({tab: widgetHistory.tab})
                if (claimed.length === 0) {
                  const ancestors = ancestorTabs(input.tab)
                  const found =
                    ancestors.length === 0
                      ? []
                      : yield* tx
                          .select({tab: widgetHistory.tab})
                          .from(widgetHistory)
                          .where(and(eq(widgetHistory.widget, input.widget), inArray(widgetHistory.tab, ancestors)))
                  const inherited = ancestors.find((ancestor) => found.some((row) => row.tab === ancestor))
                  yield* tx
                    .insert(widgetHistory)
                    .values({widget: input.widget, tab: input.tab, writer: input.writer, seenAt: now})
                  if (inherited !== undefined)
                    yield* tx.insert(widgetHistoryCommand).select(
                      tx
                        .select({
                          widget: widgetHistoryCommand.widget,
                          tab: sql<BrowserTabId>`${input.tab}`.as('copied_tab'),
                          seq: widgetHistoryCommand.seq,
                          command: widgetHistoryCommand.command,
                        })
                        .from(widgetHistoryCommand)
                        .where(commandsKey({widget: input.widget, tab: inherited})),
                    )
                  yield* tx
                    .delete(widgetHistory)
                    .where(
                      sql`rowid IN (SELECT rowid FROM ${widgetHistory} WHERE ${widgetHistory.widget} = ${input.widget} ORDER BY ${widgetHistory.seenAt} DESC, rowid DESC LIMIT -1 OFFSET ${ROWS_PER_WIDGET})`,
                    )
                }
                const rows = yield* tx
                  .select({command: widgetHistoryCommand.command})
                  .from(widgetHistoryCommand)
                  .where(commandsKey(input))
                  .orderBy(asc(widgetHistoryCommand.seq))
                return {commands: rows.map((row) => row.command)}
              }),
            ),
          ),
          Effect.orDie,
          Effect.withSpan('core.history.read'),
        )

      const append = (input: WidgetHistoryAppend) =>
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((now) =>
            db.transaction((tx) =>
              Effect.gen(function* () {
                const outcome = WidgetHistoryAppendOutcome.enum
                const [row] = yield* tx.select({writer: widgetHistory.writer}).from(widgetHistory).where(rowKey(input))
                if (row === undefined) return outcome.gone
                if (row.writer !== input.writer) return outcome.taken
                const [held = {count: 0, last: null}] = yield* tx
                  .select({count: count(), last: max(widgetHistoryCommand.seq)})
                  .from(widgetHistoryCommand)
                  .where(commandsKey(input))
                const kept = input.truncate ? {count: 0, last: null} : held
                if (kept.count + input.commands.length > COMMANDS_PER_TAB) return outcome.full
                if (input.truncate) yield* tx.delete(widgetHistoryCommand).where(commandsKey(input))
                const first = (kept.last ?? -1) + 1
                if (input.commands.length > 0)
                  yield* tx.insert(widgetHistoryCommand).values(
                    input.commands.map((command, offset) => ({
                      widget: input.widget,
                      tab: input.tab,
                      seq: first + offset,
                      command,
                    })),
                  )
                yield* tx.update(widgetHistory).set({seenAt: now}).where(rowKey(input))
                return outcome.written
              }),
            ),
          ),
          Effect.orDie,
          Effect.withSpan('core.history.append'),
        )

      const cleanup = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis
        const cutoff = now - retention.totalMs
        const deleted = yield* db
          .delete(widgetHistory)
          .where(lt(widgetHistory.seenAt, cutoff))
          .returning({tab: widgetHistory.tab})
        yield* Log.debug('[history] cleanup deleted the widget histories unseen for the retention', {
          retentionMinutes: retention.totalMinutes,
          cutoff,
          deleted: deleted.length,
        })
      }).pipe(
        Effect.catchCause((cause) => Log.warn('[history] the cleanup of the widget histories failed', {cause})),
        Effect.withSpan('core.history.cleanup'),
      )

      yield* forkRetentionCleanup('history.cleanup', retention, cleanup)

      return Service.of({read, append})
    }),
  )
}
