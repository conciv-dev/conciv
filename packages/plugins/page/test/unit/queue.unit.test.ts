import {makeMethods} from '@effect/vitest'
import {Deferred, Effect, Fiber} from 'effect'
import {describe, expect, test, vi} from 'vitest'
import {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import {makeQueues, type QueueStart, type RequestSettlement} from '../../src/queue.js'

describe('waiting on a queue', () => {
  const it = makeMethods(
    test.extend<{clock: typeof vi}>({
      clock: async ({task: _task}, use) => {
        await use(vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']}))
        vi.useRealTimers()
      },
    }),
  )

  it.live(
    'a wait that ends because the queue finished leaves no timer running, so a stopped engine leaves nothing behind',
    ({clock}) =>
      Effect.gen(function* () {
        const sessionId = SessionId.parse('ses_7d1c2f3a-0b4e-4c5d-8e9f-a0b1c2d3e4f5')
        const reply = yield* Deferred.make<RequestSettlement>()
        const queues = yield* makeQueues({
          play: () => Effect.succeed([reply]),
          journal: () => Effect.void,
        })
        const {queueId} = yield* queues.start(sessionId, {
          tabId: BrowserTabId.parse('tab_11111111-1111-4111-8111-111111111111'),
          agentId: 'agent',
          toolCallId: 'c1',
          origin: 'chat',
          client: null,
          clientSession: null,
          browserTabId: null,
          action: {
            type: 'queue_async',
            actions: [{tool: 'page_click', selector: '#buy'}],
          } satisfies QueueStart['action'],
        })

        const waiting = yield* Effect.forkChild(queues.wait(sessionId, queueId, 60_000))
        yield* Deferred.succeed(reply, {ok: true, result: {value: true, files: []}})

        expect(yield* Fiber.join(waiting)).toMatchObject({queueId})
        yield* Effect.promise(() => clock.advanceTimersByTimeAsync(0))
        expect(clock.getTimerCount()).toBe(0)
      }),
  )
})
