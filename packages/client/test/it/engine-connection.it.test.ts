import {describe, expect} from 'vitest'
import {briefTimings, test} from '../utils/engine-stand-in.js'
import {isEngineUnreachable, makeEngineRpcClient} from '../../src/promise/index.js'

describe('the panel against an engine that restarts', () => {
  test('reaches the engine, loses it when the engine goes away, waits longer before each try while it stays away, reaches it again when it comes back, and is over for good once the panel closes', async ({
    engine,
    panel,
  }) => {
    engine.accept()
    await panel.reachable(true)
    const open = await engine.opened()

    engine.refuse()
    open.close()
    await panel.reachable(false)

    const first = await engine.refused()
    const second = await engine.refused()
    const third = await engine.refused()
    expect(second - first).toBeGreaterThanOrEqual(briefTimings.reconnectMinDelayMs * briefTimings.reconnectDelayGrowth)
    expect(third - second).toBeGreaterThanOrEqual(
      briefTimings.reconnectMinDelayMs * briefTimings.reconnectDelayGrowth ** 2,
    )

    engine.accept()
    await panel.reachable(true)

    panel.connection.dispose()
    expect(panel.connection.trust.status()).toBe('unreachable')
  })
})

describe('the panel against an engine that answers nothing', () => {
  test('answers the trust check instead of holding it open for ever, and fails a call made with no socket as unreachable within the call deadline', async ({
    panel,
  }) => {
    const asked = panel.connection.trust.requestTrust()
    expect(panel.connection.trust.status()).toBe('checking')
    expect(await asked).toBe(false)
    expect(panel.connection.trust.status()).toBe('unreachable')

    const rpc = makeEngineRpcClient(() => panel.connection)
    const started = Date.now()
    const failed: unknown = await rpc.sessions.list({}).catch((error: unknown) => error)

    expect(isEngineUnreachable(failed)).toBe(true)
    expect(Date.now() - started).toBeLessThan(1500)
  })
})
