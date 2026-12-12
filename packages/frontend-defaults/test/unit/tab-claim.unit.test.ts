// @vitest-environment node
import {describe, expect, it} from 'vitest'
import {evlogLog} from '@internal/log'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {claimBrowserTab} from '../../src/runtime/browser-tab/tab-claim.js'
import {mapStorage, unreadableStorage} from '../utils/map-storage.js'

describe('a named widget claims its browser tab id', () => {
  const log = evlogLog(() => {})

  it('a stored id is claimed, a second claim of it gets a saved id derived from it, and the first id is claimed again once its scope closes', async () => {
    const first = BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
    const storage = mapStorage({'conciv-tab-id:docs': first})
    const firstScope = new AbortController()
    const secondScope = new AbortController()
    const thirdScope = new AbortController()
    const claim = (scope: AbortController, from = storage) =>
      claimBrowserTab({widget: 'docs', storage: from, locks: navigator.locks, log}, scope.signal)

    expect(await claim(firstScope)).toEqual({tab: first, persist: true})
    const second = await claim(secondScope)
    expect(second).toEqual({tab: expect.stringMatching(new RegExp(`^${first}\\.[a-f0-9-]{36}$`, 'u')), persist: true})
    expect(storage.values.get('conciv-tab-id:docs')).toBe(second.tab)

    firstScope.abort()
    await navigator.locks.request(`conciv-tab:${first}`, () => undefined)
    expect(await claim(thirdScope, mapStorage({'conciv-tab-id:docs': first}))).toEqual({tab: first, persist: true})
    secondScope.abort()
    thirdScope.abort()
  })

  const stored = BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
  it.each([
    {name: 'a foreign stored value', storage: mapStorage({'conciv-tab-id:docs': 'nope'}), locks: true, saved: 'the id'},
    {
      name: 'no lock manager',
      storage: mapStorage({'conciv-tab-id:docs': stored}),
      locks: false,
      saved: 'the stored id',
    },
    {name: 'a storage that cannot be read', storage: unreadableStorage(), locks: true, saved: 'nothing'},
  ])('$name still gives a valid id that is not persisted, and saves $saved', async ({storage, locks, saved}) => {
    const scope = new AbortController()
    const {tab: id, persist} = await claimBrowserTab(
      {widget: 'docs', storage, locks: locks ? navigator.locks : undefined, log},
      scope.signal,
    )
    scope.abort()
    expect(BrowserTabId.safeParse(id).success).toBe(true)
    expect(persist).toBe(saved === 'the id')
    const expected = {'the id': id, 'the stored id': stored, nothing: undefined}[saved]
    expect(storage.values.get('conciv-tab-id:docs')).toBe(expected)
    if (saved === 'the stored id') expect(id).toBe(stored)
  })
})
