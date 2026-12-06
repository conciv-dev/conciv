import {and, eq, inArray, lt, sql} from 'drizzle-orm'
import {Clock, Context, Effect, Layer} from 'effect'
import type {Retention} from '@conciv/types/config-types'
import type {WidgetHistoryRead, WidgetHistoryWrite} from '@conciv/protocol/schema/browser-tab'
import * as Database from '@conciv/backend-app-api/core/database/database'
import {widgetHistory} from '../../db/schema.js'
import {forkRetentionCleanup} from '../../util/retention.js'

export const ROWS_PER_WIDGET = 200

const EMPTY_HISTORY = JSON.stringify({entries: [{href: '/'}], index: 0})

export interface Interface {
  readonly read: (input: WidgetHistoryRead) => Effect.Effect<{value: string; created: boolean}>
  readonly write: (input: WidgetHistoryWrite) => Effect.Effect<{applied: boolean}>
}

export const Service = Context.Service<Interface>('@conciv/WidgetHistory')

export function ancestorTabs(tab: string): string[] {
  const segments = tab.split('.')
  return segments.slice(1).map((_, depth) => segments.slice(0, segments.length - 1 - depth).join('.'))
}

function nearest(ancestors: readonly string[], rows: ReadonlyArray<{tab: string; value: string}>): string | undefined {
  return ancestors.map((tab) => rows.find((row) => row.tab === tab)).find((row) => row !== undefined)?.value
}

function rowKey(input: Pick<WidgetHistoryRead, 'widget' | 'tab'>) {
  return and(eq(widgetHistory.widget, input.widget), eq(widgetHistory.tab, input.tab))
}

function overCap(widget: string) {
  return sql`rowid IN (SELECT rowid FROM ${widgetHistory} WHERE ${widgetHistory.widget} = ${widget} ORDER BY ${widgetHistory.seenAt} DESC, rowid DESC LIMIT -1 OFFSET ${ROWS_PER_WIDGET})`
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
                const [own] = yield* tx.select({value: widgetHistory.value}).from(widgetHistory).where(rowKey(input))
                if (own !== undefined) {
                  yield* tx.update(widgetHistory).set({writer: input.writer, seenAt: now}).where(rowKey(input))
                  return {value: own.value, created: false}
                }
                const ancestors = ancestorTabs(input.tab)
                const found =
                  ancestors.length === 0
                    ? []
                    : yield* tx
                        .select({tab: widgetHistory.tab, value: widgetHistory.value})
                        .from(widgetHistory)
                        .where(and(eq(widgetHistory.widget, input.widget), inArray(widgetHistory.tab, ancestors)))
                const inherited = nearest(ancestors, found)
                const value = inherited ?? EMPTY_HISTORY
                yield* tx
                  .insert(widgetHistory)
                  .values({widget: input.widget, tab: input.tab, value, writer: input.writer, seenAt: now})
                yield* tx.delete(widgetHistory).where(overCap(input.widget))
                return {value, created: inherited === undefined}
              }),
            ),
          ),
          Effect.orDie,
          Effect.withSpan('core.history.read'),
        )

      const write = (input: WidgetHistoryWrite) =>
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((now) =>
            db.transaction((tx) =>
              Effect.gen(function* () {
                const written = yield* tx
                  .insert(widgetHistory)
                  .values({widget: input.widget, tab: input.tab, value: input.value, writer: input.writer, seenAt: now})
                  .onConflictDoUpdate({
                    target: [widgetHistory.widget, widgetHistory.tab],
                    set: {value: input.value, seenAt: now},
                    setWhere: eq(widgetHistory.writer, input.writer),
                  })
                  .returning({tab: widgetHistory.tab})
                yield* tx.delete(widgetHistory).where(overCap(input.widget))
                return {applied: written.length > 0}
              }),
            ),
          ),
          Effect.orDie,
          Effect.withSpan('core.history.write'),
        )

      const cleanup = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis
        const cutoff = now - retention.totalMs
        const deleted = yield* db
          .delete(widgetHistory)
          .where(lt(widgetHistory.seenAt, cutoff))
          .returning({tab: widgetHistory.tab})
        yield* Effect.logDebug('[history] cleanup deleted the widget histories unseen for the retention').pipe(
          Effect.annotateLogs({retentionMinutes: retention.totalMinutes, cutoff, deleted: deleted.length}),
        )
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning('[history] the cleanup of the widget histories failed').pipe(Effect.annotateLogs({cause})),
        ),
        Effect.withSpan('core.history.cleanup'),
      )

      yield* forkRetentionCleanup(retention, cleanup)

      return Service.of({read, write})
    }),
  )
}
