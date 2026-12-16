// @vitest-environment node
import {describe, expect, it} from 'vitest'
import type {EvlogError} from 'evlog'
import {BrowserTabId} from '@conciv/types/chat-types'
import type {WebStorage} from '@internal/storage-history'
import {claimBrowserTab} from '../../src/runtime/browser-tab/tab-claim.js'
import {mapStorage, unreadableStorage} from '../utils/map-storage.js'

describe('a named widget claims its browser tab id', () => {
  const claim = (
    storage: WebStorage | undefined,
    signal: AbortSignal,
    locks: LockManager | undefined,
    reported: EvlogError[] = [],
  ) =>
    claimBrowserTab({
      widget: 'docs',
      storage,
      locks,
      signal,
      report: (error) => {
        reported.push(error)
      },
    })

  it('a missing id is made and saved, a second claim while it is held gets a saved id derived from it, and the first id is claimed again once its signal aborts', async () => {
    const storage = mapStorage()
    const first = new AbortController()
    const second = new AbortController()
    const third = new AbortController()
    const reported: EvlogError[] = []

    const made = await claim(storage, first.signal, navigator.locks, reported)
    expect(made).toEqual({tab: expect.stringMatching(/^tab_[a-f0-9-]{36}$/u), persist: true})
    expect(storage.values.get('conciv-tab-id:docs')).toBe(made.tab)

    const derived = await claim(mapStorage({'conciv-tab-id:docs': made.tab}), second.signal, navigator.locks, reported)
    expect(derived).toEqual({
      tab: expect.stringMatching(new RegExp(`^${made.tab}\\.[a-f0-9-]{36}$`, 'u')),
      persist: true,
    })

    first.abort()
    await navigator.locks.request(`conciv-tab:${made.tab}`, () => undefined)
    expect(await claim(storage, third.signal, navigator.locks, reported)).toEqual({tab: made.tab, persist: true})
    expect(reported).toEqual([])
    second.abort()
    third.abort()
  })

  const stored = BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
  it.each([
    {
      name: 'a stored id of only hyphens',
      storage: mapStorage({'conciv-tab-id:docs': `tab_${'-'.repeat(36)}`}),
      locks: true,
      saved: 'the id',
    },
    {
      name: 'no lock manager',
      storage: mapStorage({'conciv-tab-id:docs': stored}),
      locks: false,
      saved: 'the stored id',
    },
    {name: 'a storage that cannot be read', storage: unreadableStorage(), locks: true, saved: 'nothing'},
    {name: 'no storage', storage: undefined, locks: true, saved: 'nothing'},
  ])('$name still gives a valid id that is not persisted, and saves $saved', async ({storage, locks, saved}) => {
    const held = new AbortController()
    const {tab: id, persist} = await claim(storage, held.signal, locks ? navigator.locks : undefined)
    held.abort()
    expect(BrowserTabId.safeParse(id).success).toBe(true)
    expect(id).toMatch(/^tab_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u)
    expect(persist).toBe(saved === 'the id')
    const expected = {'the id': id, 'the stored id': stored, nothing: undefined}[saved]
    expect(storage?.values.get('conciv-tab-id:docs')).toBe(expected)
    if (saved === 'the stored id') expect(id).toBe(stored)
  })
})
