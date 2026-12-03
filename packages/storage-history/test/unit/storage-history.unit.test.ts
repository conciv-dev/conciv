import {expect, test} from 'vitest'
import {createWebStorageHistory} from '../../src/storage-history.js'
import {mapStorage} from '../utils/map-storage.js'

test('trimming renumbers the kept entries, so the oldest one cannot go back, also after a restore', () => {
  const storage = mapStorage()
  const history = createWebStorageHistory({storage})
  for (const step of Array.from({length: 105}, (_, index) => index)) history.push(`/screen/${step}`)
  history.go(-99)
  expect(history.location.pathname).toBe('/screen/5')
  expect(history.canGoBack()).toBe(false)
  const restored = createWebStorageHistory({storage})
  expect(restored.location.pathname).toBe('/screen/5')
  expect(restored.canGoBack()).toBe(false)
})

test.each([
  ['not json'],
  [JSON.stringify({entries: [{href: 5}], index: 0})],
  [JSON.stringify({entries: [], index: 0})],
])('a stored value %s starts at /, and reset leaves one entry that cannot go back', (stored) => {
  const storage = mapStorage({'conciv-history': stored})
  const errors: unknown[] = []
  const history = createWebStorageHistory({storage, onError: (error) => errors.push(error)})
  expect(history.location.pathname).toBe('/')
  expect(errors).toHaveLength(1)
  history.push('/a')
  history.reset('/b')
  expect(history.location.pathname).toBe('/b')
  expect(history.canGoBack()).toBe(false)
  expect(createWebStorageHistory({storage}).canGoBack()).toBe(false)
})
