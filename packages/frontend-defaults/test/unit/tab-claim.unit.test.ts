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

  it('a claim cancelled while its first step is in flight stops at that step: it saves nothing, does not persist, and answers an id of its own rather than one derived from the id the other document holds', async () => {
    const held = BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
    const storage = mapStorage({'conciv-tab-id:docs': held})
    const taken = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const holding = navigator.locks.request(`conciv-tab:${held}`, () => {
      taken.resolve()
      return release.promise
    })
    await taken.promise

    const cancelled = new AbortController()
    const claiming = claim(storage, cancelled.signal, navigator.locks)
    cancelled.abort()

    const cancelledClaim = await claiming
    expect(cancelledClaim).toEqual({tab: expect.stringMatching(/^tab_[a-f0-9-]{36}$/u), persist: false})
    expect(cancelledClaim.tab, 'an id derived from the held one, which only the lock step mints').not.toContain('.')
    expect(storage.values.get('conciv-tab-id:docs')).toBe(held)

    release.resolve()
    await holding
  })

  const stored = BrowserTabId.parse(`tab_${crypto.randomUUID()}`)
  it.each([
    {
      name: 'a stored id of only hyphens is not an id, so one is made and the lock proves it belongs here',
      storage: mapStorage({'conciv-tab-id:docs': `tab_${'-'.repeat(36)}`}),
      locks: true,
      keeps: 'the id this document claimed',
    },
    {
      name: 'no lock manager leaves the stored id unverifiable, so it is replaced rather than reused: another document may hold a copy of it, and not writing it back never stopped that document registering it',
      storage: mapStorage({'conciv-tab-id:docs': stored}),
      locks: false,
      keeps: 'the stored id this document did not take',
    },
    {name: 'a storage that cannot be read', storage: unreadableStorage(), locks: true, keeps: 'nothing'},
    {name: 'no storage', storage: undefined, locks: true, keeps: 'nothing'},
  ])('$name, and the storage keeps $keeps', async ({storage, locks, keeps}) => {
    const held = new AbortController()
    const {tab: id, persist} = await claim(storage, held.signal, locks ? navigator.locks : undefined)
    held.abort()
    expect(BrowserTabId.safeParse(id).success).toBe(true)
    expect(id).toMatch(/^tab_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u)
    expect(persist).toBe(keeps === 'the id this document claimed')
    const expected = {
      'the id this document claimed': id,
      'the stored id this document did not take': stored,
      nothing: undefined,
    }[keeps]
    expect(storage?.values.get('conciv-tab-id:docs')).toBe(expected)
    if (keeps === 'the stored id this document did not take') expect(id).not.toBe(stored)
  })
})
