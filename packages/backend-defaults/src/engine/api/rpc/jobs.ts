import {handlerGen} from '@orpc/effect'
import type {ContractedRouter} from '@orpc/server'
import {Effect} from 'effect'
import type {contract} from '@conciv/protocol'
import * as Job from '@conciv/backend-app-api/core/job'
import {os, type EngineRpcContext} from './mount.js'

const RESTARTED = 'Interrupted by server restart.'

type Waited = {id: string; status: Job.Status; output?: string; error?: string}

function readWaited(info: Job.Info): Waited {
  return {
    id: info.id,
    status: info.status,
    ...(info.output === undefined ? {} : {output: info.output}),
    ...(info.error === undefined ? {} : {error: info.error}),
  }
}

const waitOne = Effect.fn('JobsRpc.wait')(function* (jobs: Job.Interface, id: string, waitMs: number) {
  const live = yield* jobs.get(id)
  if (live !== undefined) {
    const {info} = yield* jobs.wait({id, timeout: waitMs})
    if (info === undefined) return []
    if (info.status !== 'running' && info.notificationID !== undefined)
      yield* jobs.completeBackground(info.notificationID)
    return [readWaited(info)]
  }
  const row = (yield* jobs.pendingBackground).find((background) => background.id === id)
  if (row === undefined) return []
  yield* jobs.completeBackground(row.notificationID)
  if (row.status === 'running') return [{id, status: 'cancelled' as const, error: RESTARTED}]
  return [
    {
      id,
      status: row.status,
      ...(row.output === undefined ? {} : {output: row.output}),
      ...(row.error === undefined ? {} : {error: row.error}),
    },
  ]
})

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
  const waited = yield* Effect.forEach(ids, (id) => waitOne(jobs, id, waitMs), {concurrency: 'unbounded'})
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
