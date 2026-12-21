import {Effect, Fiber} from 'effect'
import {describe, expect, it} from 'vitest'
import {connectDevMode} from '../../src/figma/mcp-server.js'
import {devModeServer, makeHeld, makeSessions} from '../utils/dev-mode-server.js'

describe('the Figma desktop server drops the session conciv holds', () => {
  const NODE = '1:2'

  const TWO_SESSIONS = 2

  it('answers the call before the drop, opens another session for the call after it, and keeps answering on that one', async () => {
    const sessions = makeSessions()
    const held = await devModeServer(sessions)

    const read = await Effect.runPromise(
      Effect.gen(function* () {
        const mcp = yield* connectDevMode(held.url)
        const before = yield* mcp.call('get_metadata', NODE)
        sessions.drop()
        const after = yield* mcp.call('get_metadata', NODE)
        const again = yield* mcp.call('get_metadata', NODE)
        return {before, after, again}
      }).pipe(Effect.scoped, Effect.orDie),
    )

    expect(read.before).toEqual(['the open document'])
    expect(read.after).toEqual(['the open document'])
    expect(read.again).toEqual(['the open document'])
    expect(sessions.issued()).toHaveLength(TWO_SESSIONS)

    held.server.close()
  })

  it('answers a call that was in flight when the door replaced the client under it, rather than losing it to our own close', async () => {
    const sessions = makeSessions()
    const gate = makeHeld()
    const open = await devModeServer(sessions, gate)

    const read = await Effect.runPromise(
      Effect.gen(function* () {
        const mcp = yield* connectDevMode(open.url)
        gate.holdNext()
        const waiting = yield* Effect.forkChild(mcp.call('get_metadata', NODE))
        yield* Effect.promise(() => gate.reached)
        sessions.drop()
        const replacing = yield* mcp.call('get_metadata', NODE)
        gate.release()
        const inFlight = yield* Fiber.join(waiting)
        return {replacing, inFlight}
      }).pipe(Effect.scoped, Effect.orDie),
    )

    expect(read.replacing).toEqual(['the open document'])
    expect(read.inFlight).toEqual(['the open document'])
    expect(sessions.issued()).toHaveLength(TWO_SESSIONS)

    open.server.close()
  })
})
