import {Cause, Deferred, Duration, Effect, Option} from 'effect'
import {z} from 'zod'
import type {SessionId} from '@conciv/types/chat-types'
import type {Maker} from '@conciv/protocol/schema/identifier'
import * as Job from '@conciv/backend-app-api/core/job'
import {Session} from '@conciv/backend-app-api'

export const CODE_MODE_HAND_OFF = Duration.seconds(10)

export const WAIT_JOBS_TOOL_NAME = 'wait_jobs'

export const WAIT_JOBS_MS = 20_000

export const WAIT_JOBS_DESCRIPTION =
  'Wait up to 20 seconds for the Code Mode scripts of this session that execute_typescript answered as running (status "running" with a job id), and return the result of each one that finished. Pass the job ids it named, or none for every running script of this session. A script still running is listed as running: call wait_jobs again, do not run its code again. A script the user stopped returns as cancelled.'

export const WaitJobsInputSchema = z.object({
  jobs: z
    .array(z.string())
    .optional()
    .describe('The job ids execute_typescript answered with; every running script of this session when left out.'),
})

const RESTARTED = 'Interrupted by server restart.'

export type WaitedJob = {id: string; status: Job.Status; output?: string; error?: string}

export type CodeModeWait = (
  sessionID: SessionId,
  ids: readonly string[] | undefined,
  origin: CodeModeOrigin,
) => Promise<WaitedJob[]>

export type CodeModeOrigin = 'chat' | 'mcp' | 'hub'

export type CodeModeOutcome = {text: string; failed: boolean}

export type CodeModeJobInput<Value> = {
  sessionID: SessionId
  origin: CodeModeOrigin
  callId: string
  signal?: AbortSignal
  run: (signal: AbortSignal) => Promise<Value>
  outcome: (value: Value) => CodeModeOutcome
  handedOff: (id: string) => Value
  stopped: () => Value
}

export type CodeModeJob = <Value>(input: CodeModeJobInput<Value>) => Promise<Value>

function waitInput(id: string, tab: SessionId | null) {
  return {tool: WAIT_JOBS_TOOL_NAME, input: tab === null ? {jobs: [id]} : {jobs: [id], tab}}
}

export function handedOffReply(id: string, tab: SessionId | null = null) {
  return {job: id, status: 'running', wait: waitInput(id, tab)}
}

export function waitedReply(waited: readonly WaitedJob[], tab: SessionId | null = null) {
  return {
    jobs: waited.map((job) =>
      job.status === 'running'
        ? {job: job.id, status: job.status, wait: waitInput(job.id, tab)}
        : {
            job: job.id,
            status: job.status,
            ...(job.output === undefined ? {} : {output: job.output}),
            ...(job.error === undefined ? {} : {error: job.error}),
          },
    ),
  }
}

function notice(job: Job.Info) {
  const state = job.status === 'running' ? 'cancelled' : job.status
  const body = job.output ?? job.error ?? state
  return {
    description: 'Code Mode script',
    text: `<codemode id="${job.id}" state="${state}">\n${body}\n</codemode>`,
    metadata: {source: 'codemode', jobID: job.id, state},
  }
}

function readWaited(info: Job.Info): WaitedJob {
  return {
    id: info.id,
    status: info.status,
    ...(info.output === undefined ? {} : {output: info.output}),
    ...(info.error === undefined ? {} : {error: info.error}),
  }
}

export const waitJob = Effect.fn('CodeModeJob.waitJob')(function* (jobs: Job.Interface, id: string, waitMs: number) {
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

export const waitSessionJobs = Effect.fn('CodeModeJob.waitSession')(function* (
  sessionID: SessionId,
  ids: readonly string[] | undefined,
  waitMs: number,
  origin: CodeModeOrigin,
) {
  const jobs = yield* Job.Service
  const pending = (yield* jobs.pendingBackground).flatMap((row) =>
    row.recovery.kind === 'codemode' && row.recovery.sessionID === sessionID ? [row.id] : [],
  )
  const hubStarted = yield* Effect.forEach(pending, (id) =>
    jobs.get(id).pipe(Effect.map((info) => (info?.metadata?.['origin'] === 'hub' ? [id] : []))),
  )
  const owned = origin === 'hub' ? hubStarted.flat() : pending
  const asked = ids === undefined ? owned : ids.filter((id) => owned.includes(id))
  const waited = yield* Effect.forEach(asked, (id) => waitJob(jobs, id, waitMs), {concurrency: 'unbounded'})
  return waited.flat()
})

const pending = Effect.fn('CodeModeJob.pending')(function* (notificationID: string) {
  const jobs = yield* Job.Service
  return (yield* jobs.pendingBackground).some((row) => row.notificationID === notificationID)
})

const reportInSession = Effect.fn('CodeModeJob.report')(function* (id: string, sessionID: SessionId) {
  const jobs = yield* Job.Service
  const sessions = yield* Session.Service
  const {info} = yield* jobs.wait({id})
  if (info === undefined || info.status === 'cancelled' || info.notificationID === undefined) return
  yield* sessions.wait(sessionID)
  if (!(yield* pending(info.notificationID))) return
  yield* sessions.synthetic({id: info.notificationID, sessionID, ...notice(info)})
  yield* jobs.completeBackground(info.notificationID)
})

export function runCodeModeJob<Value>(ids: Maker, input: CodeModeJobInput<Value>) {
  return Effect.gen(function* () {
    const jobs = yield* Job.Service
    const id = `cm_${ids.ascending()}`
    const sessionID = input.sessionID
    const result = yield* Deferred.make<Value>()
    const settled = Deferred.await(result).pipe(
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause) ? Effect.succeed(input.stopped()) : Effect.failCause(cause),
      ),
    )
    const run = Effect.promise((signal) => input.run(signal)).pipe(
      Effect.interruptible,
      Effect.onExit((exit) => Deferred.done(result, exit)),
      Effect.flatMap((value) => {
        const outcome = input.outcome(value)
        return outcome.failed ? Effect.fail(new Error(outcome.text)) : Effect.succeed(outcome.text)
      }),
    )
    return yield* Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        yield* jobs.start({
          id,
          type: 'codemode',
          title: 'Code Mode script',
          metadata: {toolCallId: input.callId, origin: input.origin},
          recovery: {kind: 'codemode', sessionID, jobID: id},
          run,
          cancel: Deferred.interrupt(result).pipe(Effect.asVoid),
        })
        const blocked = yield* restore(jobs.block({id, sessionID}).pipe(Effect.timeoutOption(CODE_MODE_HAND_OFF))).pipe(
          Effect.onInterrupt(() => jobs.cancel(id)),
        )
        if (Option.isSome(blocked)) return yield* restore(settled).pipe(Effect.onInterrupt(() => jobs.cancel(id)))
        const job = yield* jobs.background(id)
        if (job?.notificationID === undefined) return yield* settled
        if (input.origin !== 'hub')
          yield* reportInSession(id, sessionID).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning(`Code Mode script ${id} could not reach its session`, cause),
            ),
            Effect.forkDetach,
          )
        return input.handedOff(id)
      }),
    )
  }).pipe(Effect.withSpan('CodeModeJob.execute'))
}

export const cancelCodeModeJobs = Effect.fn('CodeModeJob.cancelSession')(function* (sessionID: SessionId) {
  const jobs = yield* Job.Service
  yield* jobs.backgroundAll({sessionID, type: 'codemode'})
  const owned = (yield* jobs.backgroundJobs).filter((item) => item.sessionID === sessionID)
  const cancelled = yield* Effect.forEach(owned, (item) =>
    jobs
      .get(item.id)
      .pipe(
        Effect.flatMap((info) =>
          info?.status === 'running' && info.type === 'codemode'
            ? jobs.cancel(item.id).pipe(Effect.as(true))
            : Effect.succeed(false),
        ),
      ),
  )
  return cancelled.includes(true)
})
