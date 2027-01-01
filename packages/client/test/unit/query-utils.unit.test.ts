import {createORPCClient} from '@orpc/client'
import {describe, expect, test, vi} from 'vitest'
import {makeQueryUtils} from '../../src/promise/index.js'
import {MutationObserver, QueryClient} from '@tanstack/query-core'
import type {EngineClient} from '../../src/promise/engine-client.js'

describe('the engine query utils', () => {
  const it = test.extend<{clock: typeof vi}>({
    clock: async ({task: _task}, use) => {
      await use(vi.useFakeTimers())
      vi.useRealTimers()
    },
  })

  it('a first load that takes 350ms waits for the loader minimum, a refetch of data already shown does not, and a mutation does', async ({
    clock,
  }) => {
    const answers: PromiseWithResolvers<unknown>[] = []
    const engine = createORPCClient<EngineClient>({
      call: () => {
        const answer = Promise.withResolvers<unknown>()
        answers.push(answer)
        return answer.promise
      },
    })
    const answeredAfter350ms = async (work: Promise<unknown>): Promise<number> => {
      const started = Date.now()
      const settled = work.then(() => Date.now() - started)
      await clock.advanceTimersByTimeAsync(350)
      answers.shift()?.resolve({sessions: [], next: null})
      await clock.advanceTimersByTimeAsync(1000)
      return settled
    }
    const queries = new QueryClient()
    const utils = makeQueryUtils(engine, {minDelay: {ms: 300, minMs: 500}})
    const list = utils.sessions.list.queryOptions({input: {}})

    expect(await answeredAfter350ms(queries.fetchQuery(list))).toBeGreaterThanOrEqual(790)
    expect(await answeredAfter350ms(queries.fetchQuery(list))).toBeLessThan(700)
    expect(
      await answeredAfter350ms(
        new MutationObserver(queries, utils.sessions.delete.mutationOptions()).mutate({sessionId: 'ses_query_utils'}),
      ),
    ).toBeGreaterThanOrEqual(790)
    queries.clear()
  })
})
