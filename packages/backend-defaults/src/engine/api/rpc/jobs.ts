import {handlerGen} from '@orpc/effect'
import type {ContractedRouter} from '@orpc/server'
import {Effect} from 'effect'
import type {contract} from '@conciv/protocol'
import * as Job from '@conciv/backend-app-api/core/job'
import {os, type EngineRpcContext} from './mount.js'
import {waitJob} from '../../../code-mode-job.js'

export function jobsRouter(): ContractedRouter<typeof contract.jobs, EngineRpcContext> {
  return {
    list: os.jobs.list.handler(
      handlerGen(function* ({input}) {
        const jobs = yield* Job.Service
        const owned = (yield* jobs.backgroundJobs).filter((item) => item.sessionID === input.sessionId)
        const called = input.toolCallIds
        if (called === undefined) return {data: owned}
        const data = yield* Effect.filter(owned, (item) =>
          jobs.get(item.id).pipe(
            Effect.map((info) => {
              const toolCallId = info?.metadata?.toolCallId
              return typeof toolCallId === 'string' && called.includes(toolCallId)
            }),
          ),
        )
        return {data}
      }),
    ),
    wait: os.jobs.wait.handler(
      handlerGen(function* ({input}) {
        const jobs = yield* Job.Service
        const waited = yield* Effect.forEach(input.ids, (id) => waitJob(jobs, id, input.waitMs), {
          concurrency: 'unbounded',
        })
        return {data: waited.flat()}
      }),
    ),
  }
}
