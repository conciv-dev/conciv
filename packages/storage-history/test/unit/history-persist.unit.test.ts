import {Effect, Exit, Scope} from 'effect'
import {describe, expect, test} from 'vitest'
import {engineHistoryAdapter, type HistoryAdapter} from '../../src/adapter.js'
import {decodeStack, encodeStack} from '../../src/codec.js'
import {persistHistory, type HistoryChange} from '../../src/history-persist.js'
import {emptyStack, step, type Stack} from '../../src/stack.js'
import {gatedHistoryAdapter} from '../utils/gated-adapter.js'
import {listeners} from '../utils/listeners.js'
import {push} from '../utils/stack-events.js'

describe('a mounted widget keeps its history in the adapter', () => {
  const at = (href: string): Stack => step(emptyStack(), push(href))
  const current = (value: string) => {
    const decoded = decodeStack(value)
    return decoded.ok ? decoded.stack.entries[decoded.stack.index]?.href : undefined
  }

  const mount = (adapter: HistoryAdapter) => {
    const changes = listeners<HistoryChange>()
    const trust = listeners<'trusted' | 'checking' | 'untrusted'>()
    const restored = Promise.withResolvers<Stack>()
    const settled = Promise.withResolvers<'settled'>()
    const scope = Effect.runSync(Scope.make())
    Effect.runSync(
      persistHistory({
        adapter,
        changes: changes.watch,
        trust: trust.watch,
        restore: restored.resolve,
        settled: () => settled.resolve('settled'),
      }).pipe(Scope.provide(scope)),
    )
    return {changes, trust, restored: restored.promise, settled: settled.promise, scope}
  }

  test('a saved row is restored once trusted and the history settles, one write is in flight with the latest change pending, a failed write is sent again, a mount another one superseded stops writing, a mount closed while its read is pending reads nothing more, and an engine that never answers the read lets the history settle with its late answer moving nothing', async () => {
    const gated = gatedHistoryAdapter(encodeStack(at('/saved')))
    const {changes, trust, restored, settled, scope} = mount(gated.adapter)

    trust.emit('trusted')
    const read = await gated.nextRead()
    read.answer()
    expect((await restored).entries.map((entry) => entry.href)).toEqual(['/', '/saved'])
    expect(await settled).toBe('settled')

    changes.emit({stack: at('/first'), user: true})
    const first = await gated.nextWrite()
    expect(current(first.value)).toBe('/first')
    changes.emit({stack: at('/second'), user: true})
    changes.emit({stack: at('/third'), user: false})
    expect(gated.queued()).toBe(0)

    await first.answer('applied')
    const third = await gated.nextWrite()
    expect(current(third.value)).toBe('/third')
    expect(current(gated.saved())).toBe('/first')

    await third.answer('failed')
    trust.emit('checking')
    trust.emit('trusted')
    const retried = await gated.nextWrite()
    expect(current(retried.value)).toBe('/third')
    await retried.answer('applied')
    expect(current(gated.saved())).toBe('/third')

    changes.emit({stack: at('/fourth'), user: true})
    await (await gated.nextWrite()).answer('stale')
    changes.emit({stack: at('/fifth'), user: true})
    await Effect.runPromise(Scope.close(scope, Exit.void))
    expect(gated.queued()).toBe(0)
    expect([changes.count(), trust.count()]).toEqual([0, 0])
    expect(current(gated.saved())).toBe('/third')

    const closing = mount(gated.adapter)
    const outcome = Promise.race([closing.restored.then(() => 'restored'), closing.settled])
    closing.trust.emit('trusted')
    const pending = await gated.nextRead()
    expect(gated.readsOpen()).toBe(1)
    await Effect.runPromise(Scope.close(closing.scope, Exit.void))
    expect(gated.readsOpen()).toBe(0)
    pending.answer()
    expect(await Promise.race([outcome, Promise.resolve('nothing')])).toBe('nothing')

    const late = Promise.withResolvers<{value: string; created: boolean}>()
    const unanswered = Promise.withResolvers<AbortSignal | undefined>()
    const written = Promise.withResolvers<string>()
    const engine = {
      read: (_input: unknown, options?: {readonly signal?: AbortSignal}) => {
        unanswered.resolve(options?.signal)
        return late.promise
      },
      write: ({value}: {value: string}) => {
        written.resolve(value)
        return Promise.resolve({applied: true})
      },
    }
    const silent = mount(
      engineHistoryAdapter(
        engine,
        {widget: 'docs', tab: 'tab_00000000-0000-4000-8000-000000000001'},
        {readTimeoutMs: 10},
      ),
    )
    const moved = silent.restored.then(() => 'restored')
    silent.trust.emit('trusted')
    expect(await silent.settled).toBe('settled')
    expect((await unanswered.promise)?.aborted).toBe(true)
    late.resolve({value: encodeStack(at('/saved')), created: false})
    engine.read = () => Promise.resolve({value: encodeStack(at('/saved')), created: false})
    silent.changes.emit({stack: at('/mine'), user: true})
    expect(current(await written.promise)).toBe('/mine')
    expect(await Promise.race([moved, Promise.resolve('nothing')])).toBe('nothing')
    await Effect.runPromise(Scope.close(silent.scope, Exit.void))
  })
})
