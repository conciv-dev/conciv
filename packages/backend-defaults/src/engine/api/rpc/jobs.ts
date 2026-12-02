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
        return {data: (yield* jobs.backgroundJobs).filter((item) => item.sessionID === input.sessionId)}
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
