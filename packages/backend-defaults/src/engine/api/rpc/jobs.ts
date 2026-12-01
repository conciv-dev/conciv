import {handlerGen} from '@orpc/effect'
import type {ContractedRouter} from '@orpc/server'
import {Effect} from 'effect'
import type {contract} from '@conciv/protocol'
import * as Job from '@conciv/backend-app-api/core/job'
import {os, type EngineRpcContext} from './mount.js'
import {waitJob} from '../../../code-mode-job.js'

export const listJobs = Effect.fn('JobsRpc.list')(function* (
  sessionId: string,
  toolCallIds: readonly string[] | undefined,
) {
  const jobs = yield* Job.Service
  const owned = (yield* jobs.backgroundJobs).filter((item) => item.sessionID === sessionId)
  if (toolCallIds === undefined) return owned
  return yield* Effect.filter(owned, (item) =>
    jobs.get(item.id).pipe(
      Effect.map((info) => {
        const toolCallId = info?.metadata?.toolCallId
        return typeof toolCallId === 'string' && toolCallIds.includes(toolCallId)
      }),
    ),
  )
})

export const waitJobs = Effect.fn('JobsRpc.waitAll')(function* (ids: readonly string[], waitMs: number) {
  const jobs = yield* Job.Service
  const waited = yield* Effect.forEach(ids, (id) => waitJob(jobs, id, waitMs), {concurrency: 'unbounded'})
  return waited.flat()
})

export function jobsRouter(): ContractedRouter<typeof contract.jobs, EngineRpcContext> {
  return {
    list: os.jobs.list.handler(
      handlerGen(function* ({input}) {
        return {data: yield* listJobs(input.sessionId, input.toolCallIds)}
      }),
    ),
    wait: os.jobs.wait.handler(
      handlerGen(function* ({input}) {
        return {data: yield* waitJobs(input.ids, input.waitMs)}
      }),
    ),
  }
}
