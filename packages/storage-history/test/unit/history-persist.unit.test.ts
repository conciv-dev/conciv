import {describe, expect, test} from 'vitest'
import {snapshotCommands} from '../../src/history-log.js'
import {SYSTEM_MOVE, createStoredHistory} from '../../src/storage-history.js'
import {emptyStack, step, type Stack} from '../../src/stack.js'
import {gatedHistoryAdapter} from '../utils/gated-adapter.js'
import {push} from '../utils/stack-events.js'

describe('a mounted widget keeps its history in the adapter', () => {
  const at = (href: string): Stack => step(emptyStack(), push(href))
  const current = (stack: Stack | undefined) => stack?.entries[stack.index]?.href

  test('a saved row is restored once trusted and the history is ready, one write is in flight with the latest move pending, a failed write is sent again, a system move keeps no marker, a mount another one superseded stops writing, a mount destroyed while its read is pending reads nothing more, and a last write the engine never answers is given up after its deadline', async () => {
    const gated = gatedHistoryAdapter(snapshotCommands(at('/saved')))
    const {history, ready} = createStoredHistory({adapter: gated.adapter, log: {warn: () => {}}, writeDeadlineMs: 10})

    gated.trust.emit('trusted')
    const read = await gated.nextRead()
    read.answer()
    await ready
    expect(history.location.pathname).toBe('/saved')
    expect(history.length).toBe(2)

    history.push('/first')
    const first = await gated.nextWrite()
    expect(current(first.landing)).toBe('/first')
    history.push('/second')
    history.replace('/third', SYSTEM_MOVE)
    expect(history.location.state).not.toHaveProperty('conciv')
    expect(gated.queued()).toBe(0)

    await first.answer('written')
    const third = await gated.nextWrite()
    expect(current(third.landing)).toBe('/third')
    expect(third.landing?.entries.map((entry) => entry.state)).not.toContainEqual(
      expect.objectContaining({conciv: 'system'}),
    )
    expect(current(gated.saved())).toBe('/first')

    await third.answer('failed')
    gated.trust.emit('checking')
    gated.trust.emit('trusted')
    const retried = await gated.nextWrite()
    expect(current(retried.landing)).toBe('/third')
    await retried.answer('written')
    expect(current(gated.saved())).toBe('/third')

    history.push('/fourth')
    await (await gated.nextWrite()).answer('taken')
    history.push('/fifth')
    history.destroy()
    expect(gated.queued()).toBe(0)
    expect(gated.trust.count()).toBe(0)
    expect(current(gated.saved())).toBe('/third')

    const closing = createStoredHistory({adapter: gated.adapter, log: {warn: () => {}}, writeDeadlineMs: 10})
    gated.trust.emit('trusted')
    const pending = await gated.nextRead()
    expect(gated.readsOpen()).toBe(1)
    closing.history.destroy()
    expect(gated.readsOpen()).toBe(0)
    pending.answer()
    await Promise.resolve()
    expect(closing.history.location.pathname).toBe('/')

    const silent = createStoredHistory({adapter: gated.adapter, log: {warn: () => {}}, writeDeadlineMs: 10})
    gated.trust.emit('trusted')
    ;(await gated.nextRead()).answer()
    await silent.ready
    silent.history.push('/never-answered')
    await gated.nextWrite()
    silent.history.destroy()
    expect(gated.writesOpen()).toBe(1)
    await expect.poll(() => gated.writesOpen()).toBe(0)
  })
})
