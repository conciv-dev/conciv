import {it} from '@effect/vitest'
import {Effect} from 'effect'
import {describe, expect} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import * as LogRows from '@internal/logs-query/log-rows'
import {memoryLayer} from '@internal/logs-query/memory-rows'
import {openDb} from '../../src/db/connection.js'
import {logRows} from '../../src/util/observability/log-query.js'
import {answers, narrows, rows} from '../utils/log-rows-table.js'

describe('the stored log rows', () => {
  it.effect(
    'SQLite and memory give the same counts, pages in every order with ties and cursors, scans, groups, keys and top values for one table of windows, texts and pushed conditions, an object or array value is no group and no top value whether SQL or the scan counts it, and both delete the same rows',
    () =>
      Effect.gen(function* () {
        const db = yield* openDb(tempDir('conciv-log-rows-'))
        const sqlite = yield* answers.pipe(Effect.provideService(LogRows.Service, logRows(db)))
        const memory = yield* answers.pipe(Effect.provide(memoryLayer))
        const pushedAndScanned = [
          [
            {keys: [], values: [{value: 'other', count: 3}]},
            {keys: [], values: [{value: 'other', count: 3}]},
          ],
          [
            {events: [], groups: [{keys: {'data.value': 'other'}, bucket: null, count: 3}], next: null},
            {events: [], groups: [{keys: {'data.value': 'other'}, bucket: null, count: 3}], next: null},
          ],
        ]
        expect({sqlite: sqlite.top, memory: memory.top}).toEqual({sqlite: pushedAndScanned, memory: pushedAndScanned})
        expect(memory.read.map((answer, index) => [narrows[index], answer])).toEqual(
          sqlite.read.map((answer, index) => [narrows[index], answer]),
        )
        expect(memory.found).toEqual(sqlite.found)
        expect({missing: memory.missing, deleted: memory.deleted, left: memory.left}).toEqual({
          missing: undefined,
          deleted: 5,
          left: rows.length - 5,
        })
        expect({missing: sqlite.missing, deleted: sqlite.deleted, left: sqlite.left}).toEqual({
          missing: undefined,
          deleted: 5,
          left: rows.length - 5,
        })
        expect(sqlite.read.slice(1, 6).map(({count}) => count)).toEqual([1, 1, 1, 1, 1])
      }).pipe(Effect.scoped),
  )
})
