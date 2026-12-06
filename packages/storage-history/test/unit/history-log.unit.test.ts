import type {HistoryCommand} from '@conciv/protocol/schema/browser-tab'
import {expect, test} from 'vitest'
import {commandsBetween, replay, snapshotCommands} from '../../src/history-log.js'
import {emptyStack, step} from '../../src/stack.js'
import {go, push, replace} from '../utils/stack-events.js'

test('the engine’s snapshot plus the diff replays to the live stack, past the cap too, and a log that does not fit replays to what fits', () => {
  const rows = [
    {before: [push('/a')], after: [push('/b')]},
    {before: [push('/a')], after: [replace('/z')]},
    {before: [push('/a'), push('/b')], after: [go(-2)]},
    {before: [push('/a'), push('/b'), push('/c')], after: [go(-2), push('/d')]},
    {before: [push('/a')], after: [push('/b'), push('/c'), push('/d')]},
    {
      before: Array.from({length: 99}, (_, position) => push(`/screen/${position}`)),
      after: [push('/screen/99'), push('/screen/100')],
      firstCommand: {type: 'drop', count: 2},
    },
  ]
  for (const {before, after, firstCommand} of rows) {
    const base = before.reduce(step, emptyStack())
    const next = after.reduce(step, base)
    const diff = commandsBetween(base, next)
    if (firstCommand) expect(diff[0]).toEqual(firstCommand)
    expect(replay([...snapshotCommands(base), ...diff])).toEqual(next)
  }
  const overCap = Array.from({length: 101}, (_, position): HistoryCommand => ({
    type: 'entry',
    index: position,
    href: `/log/${position}`,
    state: {key: `key-${position}`},
  }))
  const capped = replay([...overCap, {type: 'index', index: 50}])
  expect(capped?.entries).toHaveLength(100)
  expect(capped?.entries[0]?.href).toBe('/log/1')
  expect(capped?.entries.map((entry) => entry.state.__TSR_index)).toEqual(
    Array.from({length: 100}, (_, position) => position),
  )
  expect(capped?.index).toBe(49)
  expect(replay([...overCap, {type: 'index', index: 0}])?.index).toBe(0)
  expect(replay([])).toBeUndefined()
  expect(
    replay([
      {type: 'entry', index: 3, href: '/x', state: {}},
      {type: 'index', index: 9},
    ]),
  ).toBeUndefined()
  const keyless = replay([
    {type: 'entry', index: 0, href: '/a', state: {}},
    {type: 'index', index: 0},
  ])
  expect(keyless?.entries[0]?.state).toEqual({key: expect.any(String), __TSR_index: 0})
})
