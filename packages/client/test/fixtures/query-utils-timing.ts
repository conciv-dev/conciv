import {createORPCClient} from '@orpc/client'
import {MutationObserver, QueryClient} from '@tanstack/query-core'
import {makeQueryUtils} from '../../src/client.js'
import type {EngineClient} from '../../src/connection/rpc-client.js'

const ANSWER_MS = 350

const engine = createORPCClient<EngineClient>({
  call: () => new Promise((resolve) => setTimeout(() => resolve({sessions: [], next: null}), ANSWER_MS)),
})

async function elapsed(work: Promise<unknown>): Promise<number> {
  const started = performance.now()
  await work
  return performance.now() - started
}

const queries = new QueryClient()
const utils = makeQueryUtils(engine)
const list = utils.sessions.list.queryOptions({input: {}})

const firstLoad = await elapsed(queries.fetchQuery(list))
const refetch = await elapsed(queries.fetchQuery(list))
const mutation = await elapsed(
  new MutationObserver(queries, utils.sessions.delete.mutationOptions()).mutate({sessionId: 'ses_query_utils'}),
)
queries.clear()

console.log(JSON.stringify({firstLoad, refetch, mutation}))
