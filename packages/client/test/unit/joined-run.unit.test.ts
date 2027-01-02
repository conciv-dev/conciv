import {describe, expect, test} from 'vitest'
import {runLifecycleEvent} from '@conciv/types/chat-event-types'
import {chatConnection, type EngineClient} from '../../src/promise/index.js'

describe('joining a run that has already ended', () => {
  test('closes the stream it opened instead of leaving the subscription on the engine', async () => {
    let closed = false
    const aborted = runLifecycleEvent.create({
      runId: 'run-1',
      phase: 'aborted',
      startedAt: 0,
      finishedAt: 0,
      serverNow: 0,
      error: null,
    })
    async function* source() {
      try {
        yield aborted
        yield aborted
      } finally {
        closed = true
      }
    }
    const rpc = {chat: {join: () => Promise.resolve(source())}} as unknown as EngineClient
    const connection = chatConnection(rpc, 'session-1')

    const seen = []
    for await (const event of connection.joinRun('run-1')) seen.push(event)

    expect(seen.length).toBeGreaterThan(0)
    expect(closed).toBe(true)
    connection.close()
  })
})
