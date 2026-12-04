import {Effect, Layer, Ref} from 'effect'
import {partition} from 'es-toolkit'
import {
  attributeKeys,
  compareRows,
  compareValues,
  groupKeys,
  matchesText,
  orderGroups,
  rankCounts,
  tally,
  toGroupCounts,
  toRecord,
  toValueCounts,
  type StoredLogEvent,
} from './rows.js'
import * as LogRows from './log-rows.js'

function narrowed(rows: readonly StoredLogEvent[], narrow: LogRows.Narrow): StoredLogEvent[] {
  return rows.filter(
    (row) =>
      (narrow.since === undefined || row.timestamp >= narrow.since) &&
      (narrow.until === undefined || row.timestamp <= narrow.until) &&
      matchesText(row, narrow.text) &&
      narrow.pushed.every(({column, values}) => values.some((value) => value === row[column])),
  )
}

function pickFields(row: StoredLogEvent, fields: ReadonlySet<string>): Readonly<Record<string, unknown>> {
  return Object.fromEntries(Object.entries(row).filter(([field]) => fields.has(field)))
}

export const memoryLayer = Layer.effect(
  LogRows.Service,
  Effect.gen(function* () {
    const stored = yield* Ref.make<readonly StoredLogEvent[]>([])
    const read = (narrow: LogRows.Narrow) => Ref.get(stored).pipe(Effect.map((rows) => narrowed(rows, narrow)))
    const records = (narrow: LogRows.Narrow) =>
      read(narrow).pipe(Effect.map((rows) => rows.map((row) => toRecord(row, true))))
    return LogRows.Service.of({
      count: (narrow) => read(narrow).pipe(Effect.map((rows) => rows.length)),
      find: (id) => Ref.get(stored).pipe(Effect.map((rows) => rows.find((row) => row.id === id))),
      page: (narrow, {order, after, size}) => {
        const sorted = compareRows(order)
        const cursor = after === undefined ? undefined : {[order.by]: after.value, id: after.id}
        return read(narrow).pipe(
          Effect.map((rows) =>
            rows
              .filter((row) => cursor === undefined || sorted(row, cursor) > 0)
              .toSorted(sorted)
              .slice(0, size),
          ),
        )
      },
      scan: (narrow, {after, size, fields}) =>
        read(narrow).pipe(
          Effect.map((rows) =>
            rows
              .filter((row) => compareValues(row.id, after) > 0)
              .toSorted((left, right) => compareValues(left.id, right.id))
              .slice(0, size)
              .map((row) => pickFields(row, fields)),
          ),
        ),
      groupCounts: (narrow, request) =>
        records(narrow).pipe(
          Effect.map((found) => orderGroups(toGroupCounts(tally(found, groupKeys(request))), request)),
        ),
      keyCounts: (narrow) =>
        records(narrow).pipe(Effect.map((found) => toValueCounts(tally(found, attributeKeys(undefined))))),
      valueCounts: (narrow, key, limit) =>
        records(narrow).pipe(Effect.map((found) => rankCounts(toValueCounts(tally(found, attributeKeys(key))), limit))),
      insert: (rows) => Ref.update(stored, (before) => [...before, ...rows]),
      deleteBefore: (cutoff) =>
        Ref.modify(stored, (rows) => {
          const [deleted, kept] = partition(rows, (row) => row.createdAt < cutoff)
          return [deleted.length, kept]
        }),
    })
  }),
)
