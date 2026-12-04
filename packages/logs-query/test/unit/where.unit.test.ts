import {Result} from 'effect'
import {describe, expect, it} from 'vitest'
import {acceptsRow, compileWhere, makeWhereEnvironment} from '../../src/where.js'
import {toRecord} from '../../src/rows.js'
import {compiled, pushedHolds, rows} from '../utils/rows.js'

describe('the logs where', () => {
  it.each([
    ['level == "error"', [{column: 'level', values: ['error']}], true, [1]],
    ['level in ["error", "fatal"]', [{column: 'level', values: ['error', 'fatal']}], true, [1, 2]],
    [
      'service == "shop" && source == "client"',
      [
        {column: 'service', values: ['shop']},
        {column: 'source', values: ['client']},
      ],
      true,
      [1, 4],
    ],
    [
      'sessionId == "s1" && status == 404',
      [
        {column: 'sessionId', values: ['s1']},
        {column: 'status', values: [404]},
      ],
      true,
      [1],
    ],
    ['level == "error" && message.contains("x")', [{column: 'level', values: ['error']}], false, []],
    ['status == "404"', [], false, []],
    ['status == 404.0', [], false, [1, 5]],
    ['status == -1', [], false, []],
    ['"error" == level', [], false, [1]],
    ['level == "error" || level == "fatal"', [], false, [1, 2]],
    ['!(level == "error")', [], false, [2, 3, 4, 5]],
    ['service in ["shop"]', [], false, [1, 3, 4, 5]],
    ['level in ["error", 1]', [], false, [1]],
    ['data.kind == "request"', [], false, [3]],
    ['status >= 500', [], false, [2]],
    ['status >= "500"', [], false, []],
    ['!(status == 404)', [], false, [2, 4]],
    ['data.?http.?method.orValue("") == "GET"', [], false, [3]],
    ['has(data.status)', [], false, [4]],
    ['!(data.kind == "request")', [], false, [4]],
    ['message.matches("^[Ee]vent")', [], false, [1, 3]],
    ['message.contains("ALPHA")', [], false, [1]],
    ['has(data.kind) && level == "info"', [{column: 'level', values: ['info']}], false, [3]],
    ['type(data.kind) == string', [], false, [3, 4]],
    ['true', [], false, [1, 2, 3, 4, 5]],
  ])(
    '%s pushes down %j and is whole: %s, CEL accepts the rows %j, and every pushed condition keeps every row CEL accepts',
    (where, pushed, complete, ids) => {
      const found = compiled(where)
      expect(found.pushed).toEqual(pushed)
      expect(found.complete).toBe(complete)
      const accepted = rows.filter((stored) => acceptsRow(found, toRecord(stored, true)).kind === 'match')
      expect(accepted.map((stored) => stored.id)).toEqual(ids)
      for (const condition of found.pushed)
        expect(rows.filter((stored) => pushedHolds(condition, stored))).toEqual(expect.arrayContaining(accepted))
    },
  )

  it.each([
    ['statsu == 1', 'Unknown field "statsu" in the logs where.', 0],
    ['strin == "x"', 'Unknown field "strin" in the logs where.', 0],
    ['level == "x" && data.items.exists(item, item == 1) && item == 2', 'Unknown field "item" in the logs where.', 54],
    ['plugin == "tanstack"', 'Unknown field "plugin" in the logs where.', 0],
    ['cel.bind(x, 1, x == 1)', 'Unknown field "cel" in the logs where.', 0],
    ['has(status)', 'has() invalid argument', 4],
    ['level == "x" && size(level)', "Logical operator requires bool operands, got 'int'", 0],
    ['1 + 1', 'the where gives int, not true or false', 0],
    ['status >=', 'The logs where ends before the expression is complete.', 9],
    ['level == "x" && == 1', 'The logs where has a token that does not belong here.', 16],
  ])('%s is refused: %s, at %i', (where, detail, position) => {
    const result = compileWhere(makeWhereEnvironment(), where)
    expect(Result.isFailure(result) ? result.failure : undefined).toMatchObject({detail, position})
    if (detail.startsWith('Unknown field'))
      expect(Result.isFailure(result) ? result.failure.fix : undefined).toBe(
        'Available: data, durationMs, environment, error, id, level, message, method, path, requestId, service, sessionId, source, status, timestamp',
      )
  })
})
