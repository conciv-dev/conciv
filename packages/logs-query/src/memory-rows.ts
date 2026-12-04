import {Effect} from 'effect'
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

function records(rows: readonly StoredLogEvent[], narrow: LogRows.Narrow) {
  return narrowed(rows, narrow).map((row) => toRecord(row, true))
}

function pickFields(row: StoredLogEvent, fields: ReadonlySet<string>): Readonly<Record<string, unknown>> {
  return Object.fromEntries(Object.entries(row).filter(([field]) => fields.has(field)))
}

export function memoryRows(): LogRows.Interface {
  const store: {rows: StoredLogEvent[]} = {rows: []}
  return LogRows.Service.of({
    count: (narrow) => Effect.sync(() => narrowed(store.rows, narrow).length),
    find: (id) => Effect.sync(() => store.rows.find((row) => row.id === id)),
    page: (narrow, {order, after, size}) =>
      Effect.sync(() => {
        const sorted = compareRows(order)
        const cursor = after === undefined ? undefined : {[order.by]: after.value, id: after.id}
        return narrowed(store.rows, narrow)
          .filter((row) => cursor === undefined || sorted(row, cursor) > 0)
          .toSorted(sorted)
          .slice(0, size)
      }),
    scan: (narrow, {after, size, fields}) =>
      Effect.sync(() =>
        narrowed(store.rows, narrow)
          .filter((row) => compareValues(row.id, after) > 0)
          .toSorted((left, right) => compareValues(left.id, right.id))
          .slice(0, size)
          .map((row) => pickFields(row, fields)),
      ),
    groupCounts: (narrow, request) =>
      Effect.sync(() => orderGroups(toGroupCounts(tally(records(store.rows, narrow), groupKeys(request))), request)),
    keyCounts: (narrow) =>
      Effect.sync(() => toValueCounts(tally(records(store.rows, narrow), attributeKeys(undefined)))),
    valueCounts: (narrow, key, limit) =>
      Effect.sync(() => rankCounts(toValueCounts(tally(records(store.rows, narrow), attributeKeys(key))), limit)),
    insert: (rows) =>
      Effect.sync(() => {
        store.rows = [...store.rows, ...rows]
      }),
    deleteBefore: (cutoff) =>
      Effect.sync(() => {
        const [deleted, kept] = partition(store.rows, (row) => row.createdAt < cutoff)
        store.rows = kept
        return deleted.length
      }),
  })
}
