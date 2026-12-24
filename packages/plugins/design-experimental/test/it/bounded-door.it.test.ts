import {Effect, Fiber, Result} from 'effect'
import {TestClock} from 'effect/testing'
import {describe, expect, it} from 'vitest'
import {designErrors} from '../../src/errors/errors.js'
import {mcpDesignSource} from '../../src/figma/mcp-design-source.js'
import {connectDevMode, CONTEXT_MS, FIGMA_DESKTOP_DOOR} from '../../src/figma/mcp-server.js'
import {devModeServer, makeHeld, makeSessions} from '../utils/dev-mode-server.js'
import {boundedContextMcp, buttonRef} from '../utils/figma-mcp.js'

describe('the Figma desktop server is still reading a cold file when the bound on the call runs out', () => {
  const NODE = '2423:2754'

  it('fails the call as bounded, naming the deadline it hit, rather than as a door that could not be reached', async () => {
    const sessions = makeSessions()
    const gate = makeHeld()
    const open = await devModeServer(sessions, gate)

    const asked = await Effect.runPromise(
      Effect.gen(function* readPastTheBound() {
        const mcp = yield* connectDevMode(open.url)
        gate.holdNext()
        const waiting = yield* Effect.forkChild(Effect.result(mcp.call('get_design_context', NODE)))
        yield* Effect.promise(() => gate.reached)
        yield* TestClock.adjust(CONTEXT_MS)
        const answer = yield* Fiber.join(waiting)
        gate.release()
        return answer
      }).pipe(Effect.provide(TestClock.layer()), Effect.scoped, Effect.orDie),
    )

    expect(Result.isFailure(asked)).toBe(true)
    expect(Result.isFailure(asked) ? asked.failure.code : null).toBe(designErrors.FIGMA_BOUNDED.code)
    expect(Result.isFailure(asked) ? asked.failure.message : '').toContain(String(CONTEXT_MS))

    open.server.close()
  })

  it('reads the design from the calls that did answer and says the design context was bounded out with the deadline it hit, so a thin design is never read as a design that states nothing', async () => {
    const tree = await Effect.runPromise(mcpDesignSource(boundedContextMcp()).read({ref: buttonRef}).pipe(Effect.orDie))

    expect(tree.unread).toMatchObject([
      {
        how: 'uncarried',
        door: FIGMA_DESKTOP_DOOR,
        call: 'get_design_context',
        facts: ['opacity', 'reflow', 'constraints'],
      },
      {
        how: 'bounded',
        deadline: CONTEXT_MS,
        door: FIGMA_DESKTOP_DOOR,
        call: 'get_design_context',
        facts: ['text', 'fills', 'autoLayout'],
      },
    ])
    expect(
      tree.unread?.find((one) => one.how === 'bounded')?.reason,
      'the bounded entry is found by what it says rather than by where it sits, because a fact moving out of the uncarried list shifts every index after it',
    ).toContain('cut short')
    expect(tree.served).toEqual({door: FIGMA_DESKTOP_DOOR, read: 'fresh', age: 0})
    expect(Object.keys(tree.byKey).length).toBeGreaterThan(1)
  })
})
