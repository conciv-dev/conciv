import {expect, test} from 'vitest'
import {emptyStack, step} from '../../src/stack.js'
import {createStoredHistory, SYSTEM_MOVE, type HistoryChange} from '../../src/storage-history.js'
import {push} from '../utils/stack-events.js'

test('every move is reported with whether the user made it, a system marker is not kept, a restore swaps the whole stack and a reset empties it without a report, and destroy stops the reports', () => {
  const stored = createStoredHistory()
  const seen: HistoryChange[] = []
  stored.changes((change) => seen.push(change))
  const reported = () => seen.map((change) => [change.stack.entries[change.stack.index]?.href, change.user])

  stored.history.replace('/login', SYSTEM_MOVE)
  stored.history.push('/panel/a')
  stored.history.back()
  expect(reported()).toEqual([
    ['/login', false],
    ['/panel/a', true],
    ['/login', true],
  ])
  expect(stored.history.location.state).not.toHaveProperty('conciv')
  expect(seen.flatMap((change) => change.stack.entries.map((entry) => entry.state))).not.toContainEqual(
    expect.objectContaining({conciv: 'system'}),
  )

  stored.restore(step(emptyStack(), push('/saved')))
  expect(stored.history.location.pathname).toBe('/saved')
  expect(stored.history.length).toBe(2)
  expect(seen).toHaveLength(3)

  stored.reset()
  expect(stored.history.location.pathname).toBe('/')
  expect(stored.history.length).toBe(1)
  expect(seen).toHaveLength(3)

  stored.history.destroy()
  stored.history.push('/after')
  expect(stored.history.location.pathname).toBe('/after')
  expect(seen).toHaveLength(3)
})
