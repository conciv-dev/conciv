import {it} from '@effect/vitest'
import {Effect} from 'effect'
import {describe, expect} from 'vitest'
import {LogsAttributesInput, LogsQueryInput} from '@conciv/protocol'
import * as LogRows from '../../src/log-rows.js'
import * as Logs from '../../src/logs.js'
import {memoryLayer} from '../../src/memory-rows.js'
import {SCAN_CAP} from '../../src/rows.js'
import {clientEventRow} from '../../src/client-event.js'

describe('the scan cap', () => {
  it.effect(
    'a where SQL cannot narrow over more rows than the cap is refused for rows, groups and attributes, and a pushed one is answered',
    () =>
      Effect.gen(function* () {
        const stored = clientEventRow(
          {level: 'info', timestamp: '2026-12-02T10:00:00.000Z', service: 'broad', fields: {}},
          Date.parse('2026-12-02T10:00:00.000Z'),
          'local',
        )
        yield* LogRows.Service.use((source) =>
          source.insert(Array.from({length: SCAN_CAP + 1}, (_, index) => ({...stored, id: `broad-${index}`}))),
        )
        const query = (input: LogsQueryInput) => Logs.query(LogsQueryInput.parse(input))
        const attributes = (input: LogsAttributesInput) => Logs.attributes(LogsAttributesInput.parse(input))
        expect((yield* query({where: 'service == "broad"', groupBy: ['level']})).groups).toEqual([
          {keys: {level: 'info'}, bucket: null, count: SCAN_CAP + 1},
        ])
        expect((yield* query({where: 'service == "broad"', limit: 1})).events).toHaveLength(1)
        expect((yield* attributes({where: 'service == "broad"', key: 'level'})).values).toEqual([
          {value: 'info', count: SCAN_CAP + 1},
        ])
        const tooBroad = expect.objectContaining({
          code: 'engine.LOGS_TOO_BROAD',
          message: `the logs query reads more than ${SCAN_CAP.toLocaleString('en')} rows to check its where`,
        })
        expect(
          yield* Effect.all([
            Effect.flip(query({where: 'service == "broad" || false', groupBy: ['level']})),
            Effect.flip(query({where: 'message.contains("zzz")'})),
            Effect.flip(attributes({where: 'service == "broad" || false'})),
          ]),
        ).toEqual([tooBroad, tooBroad, tooBroad])
      }).pipe(Effect.provide(memoryLayer)),
  )
})
