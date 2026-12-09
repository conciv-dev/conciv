import {Effect, Exit, Scope} from 'effect'
import {describe, expect, test} from 'vitest'
import {plainLog} from '@internal/log'
import {snapshotCommands} from '../../src/history-log.js'
import {persistHistory, type HistoryChange} from '../../src/history-persist.js'
import {emptyStack, step, type Stack} from '../../src/stack.js'
import {gatedHistoryAdapter} from '../utils/gated-adapter.js'
import {listeners} from '../utils/listeners.js'
import {push} from '../utils/stack-events.js'

describe('a mounted widget keeps its history in the adapter', () => {
  const at = (href: string): Stack => step(emptyStack(), push(href))
  const current = (stack: Stack | undefined) => stack?.entries[stack.index]?.href

  const mount = (gated: ReturnType<typeof gatedHistoryAdapter>) => {
    const changes = listeners<HistoryChange>()
    const trust = listeners<'trusted' | 'checking' | 'untrusted'>()
    const restored = Promise.withResolvers<Stack>()
    const settled = Promise.withResolvers<'settled'>()
    const scope = Effect.runSync(Scope.make())
    Effect.runSync(
      persistHistory({
        log: plainLog(() => undefined),
        adapter: gated.adapter,
        changes: changes.watch,
        trust: trust.watch,
        restore: restored.resolve,
        settled: () => settled.resolve('settled'),
      }).pipe(Scope.provide(scope)),
    )
    return {changes, trust, restored: restored.promise, settled: settled.promise, scope}
  }

  test('a saved row is restored once trusted and the history settles, one write is in flight with the latest change pending, a failed write is sent again, a mount another one superseded stops writing, and a mount closed while its read is pending reads nothing more', async () => {
    const gated = gatedHistoryAdapter(snapshotCommands(at('/saved')))
    const {changes, trust, restored, settled, scope} = mount(gated)

    trust.emit('trusted')
    const read = await gated.nextRead()
    read.answer()
    expect((await restored).entries.map((entry) => entry.href)).toEqual(['/', '/saved'])
    expect(await settled).toBe('settled')

    changes.emit({stack: at('/first'), user: true})
    const first = await gated.nextWrite()
    expect(current(first.landing)).toBe('/first')
    changes.emit({stack: at('/second'), user: true})
    changes.emit({stack: at('/third'), user: false})
    expect(gated.queued()).toBe(0)

    await first.answer('written')
    const third = await gated.nextWrite()
    expect(current(third.landing)).toBe('/third')
    expect(current(gated.saved())).toBe('/first')

    await third.answer('failed')
    trust.emit('checking')
    trust.emit('trusted')
    const retried = await gated.nextWrite()
    expect(current(retried.landing)).toBe('/third')
    await retried.answer('written')
    expect(current(gated.saved())).toBe('/third')

    changes.emit({stack: at('/fourth'), user: true})
    await (await gated.nextWrite()).answer('taken')
    changes.emit({stack: at('/fifth'), user: true})
    await Effect.runPromise(Scope.close(scope, Exit.void))
    expect(gated.queued()).toBe(0)
    expect([changes.count(), trust.count()]).toEqual([0, 0])
    expect(current(gated.saved())).toBe('/third')

    const closing = mount(gated)
    const outcome = Promise.race([closing.restored.then(() => 'restored'), closing.settled])
    closing.trust.emit('trusted')
    const pending = await gated.nextRead()
    expect(gated.readsOpen()).toBe(1)
    await Effect.runPromise(Scope.close(closing.scope, Exit.void))
    expect(gated.readsOpen()).toBe(0)
    pending.answer()
    expect(await Promise.race([outcome, Promise.resolve('nothing')])).toBe('nothing')
  })
})
