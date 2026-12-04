import {expect, test} from 'vitest'
import type {EvlogError} from 'evlog'
import {createWebStorageHistory} from '../../src/storage-history.js'
import {mapStorage, refusingStorage} from '../utils/map-storage.js'

test('a push survives a new history on the same storage, and a refused write is reported while navigation goes on', () => {
  const errors: EvlogError[] = []
  const onError = (error: EvlogError) => errors.push(error)
  const storage = mapStorage()
  createWebStorageHistory({storage, key: 'conciv-history:docs', onError}).push('/panel/a')
  expect(createWebStorageHistory({storage, key: 'conciv-history:docs', onError}).location.pathname).toBe('/panel/a')
  expect(errors).toEqual([])

  const refused = createWebStorageHistory({storage: refusingStorage(), key: 'conciv-history:docs', onError})
  refused.push('/panel/b')
  expect(refused.location.pathname).toBe('/panel/b')
  expect(errors.map((error) => error.code)).toEqual(['persistence.NOT_STORED'])
})
