import {Result} from 'effect'
import {describe, expect, it} from 'vitest'
import {acceptsRow, compileWhere, makeWhereEnvironment} from '../../src/where.js'
import {toRecord} from '../../src/rows.js'
import {compiled, pushedHolds, rows} from '../utils/rows.js'

describe('the logs where', () => {
  it.each([
    ['level == "error"', [{column: 'level', values: ['error']}], true],
    ['level in ["error", "fatal"]', [{column: 'level', values: ['error', 'fatal']}], true],
    [
      'service == "shop" && source == "client"',
      [
        {column: 'service', values: ['shop']},
        {column: 'source', values: ['client']},
      ],
      true,
    ],
    [
      'sessionId == "s1" && status == 404',
      [
        {column: 'sessionId', values: ['s1']},
        {column: 'status', values: [404]},
      ],
      true,
    ],
    ['level == "error" && message.contains("x")', [{column: 'level', values: ['error']}], false],
    ['status == "404"', [], false],
    ['status == 404.0', [], false],
    ['status == -1', [], false],
    ['"error" == level', [], false],
    ['level == "error" || level == "fatal"', [], false],
    ['!(level == "error")', [], false],
    ['service in ["shop"]', [], false],
    ['level in ["error", 1]', [], false],
    ['data.kind == "request"', [], false],
    ['status >= 500', [], false],
    ['has(data.kind) && level == "info"', [{column: 'level', values: ['info']}], false],
    ['true', [], false],
  ])(
    '%s pushes down %j and is whole: %s, and every pushed condition keeps every row CEL accepts',
    (where, pushed, complete) => {
      const found = compiled(where)
      expect(found.pushed).toEqual(pushed)
      expect(found.complete).toBe(complete)
      const accepted = rows.filter((stored) => acceptsRow(found, toRecord(stored, true)).kind === 'match')
      for (const condition of found.pushed)
        expect(rows.filter((stored) => pushedHolds(condition, stored))).toEqual(expect.arrayContaining(accepted))
    },
  )

  it.each([
    ['statsu == 1', 'Unknown field "statsu" in the logs where.', 0],
    ['level == "x" && data.items.exists(item, item == 1) && item == 2', 'Unknown field "item" in the logs where.', 54],
    ['plugin == "tanstack"', 'Unknown field "plugin" in the logs where.', 0],
    ['cel.bind(x, 1, x == 1)', 'Unknown field "cel" in the logs where.', 0],
    ['has(status)', 'has() invalid argument', 4],
    ['1 + 1', 'the where gives int, not true or false', 0],
    ['status >=', 'Unexpected token: EOF', 9],
    ['level == "x" &&', 'Unexpected token: EOF', 15],
  ])('%s is refused: %s, at %i', (where, detail, position) => {
    const result = compileWhere(makeWhereEnvironment(), where)
    expect(Result.isFailure(result) ? result.failure : undefined).toMatchObject({detail, position})
    if (detail.startsWith('Unknown field'))
      expect(Result.isFailure(result) ? result.failure.fix : undefined).toBe(
        'Available: data, durationMs, environment, error, id, level, message, method, path, requestId, service, sessionId, source, status, timestamp',
      )
  })
})
