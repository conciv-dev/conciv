import {Effect, Exit, Scope} from 'effect'
import {describe, expect, test} from 'vitest'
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

  test('a saved row is restored once trusted, one write is in flight with the latest change pending, a failed write is sent again, and a mount another one superseded stops writing', async () => {
    const gated = gatedHistoryAdapter(encodeStack(at('/saved')))
    const changes = listeners<HistoryChange>()
    const trust = listeners<boolean>()
    const restored = Promise.withResolvers<Stack>()
    const scope = Effect.runSync(Scope.make())
    Effect.runSync(
      persistHistory({
        adapter: gated.adapter,
        changes: changes.watch,
        trust: trust.watch,
        restore: restored.resolve,
      }).pipe(Scope.provide(scope)),
    )

    trust.emit(true)
    expect((await restored.promise).entries.map((entry) => entry.href)).toEqual(['/', '/saved'])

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
    trust.emit(false)
    trust.emit(true)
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
  })
})
