import {assert, describe, expect, it} from 'vitest'
import {
  createPersistStoreState,
  needsPersistFlush,
  transitionPersistStore,
  type PersistStoreEvent,
} from '../../src/persistence/persist-machine'

describe('a store whose write was refused', () => {
  const walk = (events: readonly PersistStoreEvent[]) =>
    events.reduce((step, event) => transitionPersistStore(step.state, event), createPersistStoreState({raw: 'stored'}))

  const writes = (step: ReturnType<typeof walk>) =>
    step.effects.flatMap((effect) => (effect.type === 'save' ? [effect] : []))

  it('is unsaved work until a write lands, so the flush a page leaving or a widget unmounting runs writes it again, and a write that lands leaves nothing to flush', () => {
    const typed: readonly PersistStoreEvent[] = [
      {type: 'edited', baseline: undefined},
      {type: 'flushed', serialized: 'typed'},
    ]
    const writing = walk(typed)
    const [save] = writes(writing)
    assert(save, 'the flush asked for a write')
    expect(save, 'the write the flush asked for').toEqual({type: 'save', serialized: 'typed', fallback: 'stored'})
    expect(needsPersistFlush(writing.state), 'what a flush has to write while the write is in flight').toBe(false)

    const refused = walk([...typed, {type: 'write.failed', save}])
    expect(needsPersistFlush(refused.state), 'what a flush has to write after the write was refused').toBe(true)
    expect(writes(transitionPersistStore(refused.state, {type: 'flushed', serialized: 'typed'}))).toEqual([
      {type: 'save', serialized: 'typed', fallback: 'stored'},
    ])

    const landed = walk([...typed, {type: 'write.settled', save}])
    expect(needsPersistFlush(landed.state), 'what a flush has to write after the write landed').toBe(false)
  })
})
