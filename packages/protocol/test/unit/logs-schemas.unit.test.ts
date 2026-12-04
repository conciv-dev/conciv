import {describe, expect, it} from 'vitest'
import {LogsAttributesInput, LogsQueryInput} from '../../src/schema/logs.js'

describe('the logs query inputs', () => {
  it.each<[Record<string, unknown>, unknown]>([
    [{}, {limit: 200}],
    [{since: '2026-12-02T12:01:00+02:00'}, {since: '2026-12-02T10:01:00.000Z', limit: 200}],
    [
      {until: '2026-12-02T10:01:00Z', limit: 5},
      {until: '2026-12-02T10:01:00.000Z', limit: 5},
    ],
    [{since: 'garbage'}, 'refused'],
    [{since: ''}, 'refused'],
    [{until: '2026-12-03'}, 'refused'],
    [{until: '2026-12-02T10:01:00'}, 'refused'],
    [{limit: 0}, 'refused'],
    [{limit: 2001}, 'refused'],
    [{order: {by: 'durationMs', dir: 'asc'}}, {order: {by: 'durationMs', dir: 'asc'}, limit: 200}],
    [{order: {by: 'error', dir: 'asc'}}, 'refused'],
    [{order: {by: 'count', dir: 'desc'}}, 'refused'],
    [
      {groupBy: ['level'], order: {by: 'count', dir: 'desc'}},
      {groupBy: ['level'], order: {by: 'count', dir: 'desc'}, limit: 200},
    ],
    [
      {groupBy: ['level'], order: {by: 'level', dir: 'asc'}},
      {groupBy: ['level'], order: {by: 'level', dir: 'asc'}, limit: 200},
    ],
    [
      {bucket: '1h', order: {by: 'bucket', dir: 'asc'}},
      {bucket: '1h', order: {by: 'bucket', dir: 'asc'}, limit: 200},
    ],
    [{groupBy: ['level'], order: {by: 'timestamp', dir: 'asc'}}, 'refused'],
    [{groupBy: ['level', 'service', 'source', 'status']}, 'refused'],
    [{groupBy: ['data.__proto__']}, 'refused'],
  ])('logs.query takes %j as %j', (input, expected) => {
    const parsed = LogsQueryInput.safeParse(input)
    expect(parsed.success ? parsed.data : 'refused').toEqual(expected)
    if ('since' in input || 'until' in input)
      expect(LogsAttributesInput.safeParse({since: input['since'], until: input['until']}).success).toBe(
        expected !== 'refused',
      )
  })
})
