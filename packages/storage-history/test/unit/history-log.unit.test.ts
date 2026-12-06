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
    },
  ]
  for (const {before, after} of rows) {
    const base = before.reduce(step, emptyStack())
    const next = after.reduce(step, base)
    expect(replay([...snapshotCommands(base), ...commandsBetween(base, next)])).toEqual(next)
  }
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
