// @vitest-environment node
import {describe, expect, it} from 'vitest'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {evlogLog} from '@internal/log'
import {claimBrowserTab, type HeldTab} from '../../src/runtime/browser-tab/tab-claim.js'
import {mapStorage, unreadableStorage} from '../utils/map-storage.js'

describe('a named widget claims its browser tab id', () => {
  const silentLog = evlogLog(() => undefined)

  it('a stored id is claimed, a second claim of it gets a saved id derived from it, and the first id is claimed again once its scope closes', async () => {
    const first = BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
    const storage = mapStorage({'conciv-tab-id:docs': first})
    const claim = (from = storage) =>
      claimBrowserTab({widget: 'docs', storage: from, locks: navigator.locks, log: silentLog})
    const claimed = ({tab, persist}: HeldTab) => ({tab, persist})

    const firstHeld = await claim()
    expect(claimed(firstHeld)).toEqual({tab: first, persist: true})
    const second = await claim()
    expect(claimed(second)).toEqual({
      tab: expect.stringMatching(new RegExp(`^${first}\\.[a-f0-9-]{36}$`, 'u')),
      persist: true,
    })
    expect(storage.values.get('conciv-tab-id:docs')).toBe(second.tab)

    firstHeld.release()
    await navigator.locks.request(`conciv-tab:${first}`, () => undefined)
    const third = await claim(mapStorage({'conciv-tab-id:docs': first}))
    expect(claimed(third)).toEqual({tab: first, persist: true})
    second.release()
    third.release()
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
    const {
      tab: id,
      persist,
      release,
    } = await claimBrowserTab({widget: 'docs', storage, locks: locks ? navigator.locks : undefined, log: silentLog})
    release()
    expect(BrowserTabId.safeParse(id).success).toBe(true)
    expect(persist).toBe(saved === 'the id')
    const expected = {'the id': id, 'the stored id': stored, nothing: undefined}[saved]
    expect(storage.values.get('conciv-tab-id:docs')).toBe(expected)
    if (saved === 'the stored id') expect(id).toBe(stored)
  })
})
