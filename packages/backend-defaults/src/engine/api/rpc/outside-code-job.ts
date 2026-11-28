import {Deferred, Duration, Effect, Exit, Option} from 'effect'
import type {EvlogError} from 'evlog'
import {codeExecuteReply, type CodeExecuteResult} from '@conciv/protocol'
import type {Maker} from '@conciv/protocol/schema/identifier'
import type {SessionId} from '@conciv/types/chat-types'
import * as Job from '@conciv/backend-app-api/core/job'

export const OUTSIDE_HAND_OFF = Duration.seconds(10)

function replyText(result: CodeExecuteResult): string {
  return codeExecuteReply(result)
    .content.flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('\n')
}

function jobOutput(exit: Exit.Exit<CodeExecuteResult, EvlogError>): Effect.Effect<string, unknown> {
  if (Exit.isFailure(exit)) return Effect.failCause(exit.cause)
  const text = replyText(exit.value)
  return exit.value.ok ? Effect.succeed(text) : Effect.fail(new Error(text))
}

function handedOff(id: string): CodeExecuteResult {
  return {
    ok: true,
    result: `Script ${id} is still running, likely waiting for the user to approve it in the tab. Its result is not lost: call wait_jobs with the same tab to get it.`,
    logs: [],
    calls: [id],
  }
}

export const outsideCodeJob = Effect.fn('OutsideCodeJob.execute')(function* (
  ids: Maker,
  sessionID: SessionId,
  run: Effect.Effect<CodeExecuteResult, EvlogError>,
) {
  const jobs = yield* Job.Service
  const id = `cm_${ids.ascending()}`
  const result = yield* Deferred.make<CodeExecuteResult, EvlogError>()
  return yield* Effect.uninterruptibleMask((restore) =>
    Effect.gen(function* () {
      yield* jobs.start({
        id,
        type: 'codemode',
        title: 'Code Mode script',
        metadata: {toolCallId: id, origin: 'hub'},
        recovery: {kind: 'codemode', sessionID, jobID: id},
        run: run.pipe(
          Effect.interruptible,
          Effect.exit,
          Effect.tap((exit) => Deferred.done(result, exit)),
          Effect.flatMap(jobOutput),
        ),
      })
      const blocked = yield* restore(jobs.block({id, sessionID}).pipe(Effect.timeoutOption(OUTSIDE_HAND_OFF))).pipe(
        Effect.onInterrupt(() => jobs.cancel(id)),
      )
      if (Option.isSome(blocked) && blocked.value?.type === 'finished') return yield* Deferred.await(result)
      const job = yield* jobs.background(id)
      if (job?.notificationID === undefined) return yield* Deferred.await(result)
      return handedOff(id)
    }),
  )
})

export const cancelOutsideCodeJobs = Effect.fn('OutsideCodeJob.cancelSession')(function* (sessionID: SessionId) {
  const jobs = yield* Job.Service
  const owned = (yield* jobs.backgroundJobs).filter((item) => item.sessionID === sessionID)
  const cancelled = yield* Effect.forEach(owned, (item) =>
    jobs
      .get(item.id)
      .pipe(
        Effect.flatMap((info) =>
          info?.status === 'running' && info.type === 'codemode' && info.metadata?.origin === 'hub'
            ? jobs.cancel(item.id).pipe(Effect.as(true))
            : Effect.succeed(false),
        ),
      ),
  )
  return cancelled.includes(true)
})
