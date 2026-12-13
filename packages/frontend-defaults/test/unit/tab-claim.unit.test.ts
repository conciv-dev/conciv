// @vitest-environment node
import {describe, expect, it} from 'vitest'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import type {WebStorage} from '@internal/storage-history'
import {claimBrowserTab} from '../../src/runtime/browser-tab/tab-claim.js'
import {mapStorage, unreadableStorage} from '../utils/map-storage.js'

describe('a named widget claims its browser tab id', () => {
  const log = {warn: () => {}}
  const claim = (storage: WebStorage | undefined, signal: AbortSignal, locks: LockManager | undefined) =>
    claimBrowserTab({widget: 'docs', storage, locks, signal, log})

  it('a missing id is made and saved, a second claim while it is held gets a saved id derived from it, and the first id is claimed again once its signal aborts', async () => {
    const storage = mapStorage()
    const first = new AbortController()
    const second = new AbortController()
    const third = new AbortController()

    const made = await claim(storage, first.signal, navigator.locks)
    expect(made).toEqual({tab: expect.stringMatching(/^tab_[a-f0-9-]{36}$/u), persist: true})
    expect(storage.values.get('conciv-tab-id:docs')).toBe(made.tab)

    const derived = await claim(mapStorage({'conciv-tab-id:docs': made.tab}), second.signal, navigator.locks)
    expect(derived).toEqual({
      tab: expect.stringMatching(new RegExp(`^${made.tab}\\.[a-f0-9-]{36}$`, 'u')),
      persist: true,
    })

    first.abort()
    await navigator.locks.request(`conciv-tab:${made.tab}`, () => undefined)
    expect(await claim(storage, third.signal, navigator.locks)).toEqual({tab: made.tab, persist: true})
    second.abort()
    third.abort()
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
    const held = new AbortController()
    const {tab: id, persist} = await claim(storage, held.signal, locks ? navigator.locks : undefined)
    held.abort()
    expect(BrowserTabId.safeParse(id).success).toBe(true)
    expect(persist).toBe(saved === 'the id')
    const expected = {'the id': id, 'the stored id': stored, nothing: undefined}[saved]
    expect(storage.values.get('conciv-tab-id:docs')).toBe(expected)
    if (saved === 'the stored id') expect(id).toBe(stored)
  })

  it('no storage gives a fresh id that is not persisted, and no widget gives one without touching storage', async () => {
    const held = new AbortController()
    const unstored = await claim(undefined, held.signal, navigator.locks)
    expect(unstored).toEqual({tab: expect.stringMatching(/^tab_[a-f0-9-]{36}$/u), persist: false})

    const warned: unknown[] = []
    const unnamed = await claimBrowserTab({
      widget: undefined,
      storage: unreadableStorage(),
      locks: navigator.locks,
      signal: held.signal,
      log: {warn: (entry) => void warned.push(entry)},
    })
    expect(unnamed).toEqual({tab: expect.stringMatching(/^tab_[a-f0-9-]{36}$/u), persist: false})
    expect(unnamed.tab).not.toBe(unstored.tab)
    expect(warned).toEqual([])
    held.abort()
  })
})
