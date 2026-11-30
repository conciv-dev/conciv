import {Cause, Deferred, Duration, Effect, Option} from 'effect'
import type {SessionId} from '@conciv/types/chat-types'
import type {Maker} from '@conciv/protocol/schema/identifier'
import * as Job from '@conciv/backend-app-api/core/job'

export const CODE_MODE_HAND_OFF = Duration.seconds(10)

export type CodeModeOrigin = 'chat' | 'hub'

export type CodeModeOutcome = {text: string; failed: boolean}

export type CodeModeJobInput<Value> = {
  sessionID: SessionId
  origin: CodeModeOrigin
  callId: string
  signal?: AbortSignal
  run: (signal: AbortSignal) => Promise<Value>
  outcome: (value: Value) => CodeModeOutcome
  handedOff?: (id: string) => Value
  stopped: () => Value
}

export type CodeModeJob = <Value>(input: CodeModeJobInput<Value>) => Promise<Value>

export function handedOffText(id: string): string {
  return `Script ${id} is still running, likely waiting for the user to approve it in the tab. Its result is not lost: call wait_jobs with the same tab to get it.`
}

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
        const handedOff = input.handedOff
        const block = jobs.block({id, sessionID})
        const blocked = yield* restore(
          handedOff === undefined ? Effect.asSome(block) : block.pipe(Effect.timeoutOption(CODE_MODE_HAND_OFF)),
        ).pipe(Effect.onInterrupt(() => jobs.cancel(id)))
        if (Option.isSome(blocked) || handedOff === undefined)
          return yield* restore(settled).pipe(Effect.onInterrupt(() => jobs.cancel(id)))
        const job = yield* jobs.background(id)
        if (job?.notificationID === undefined) return yield* settled
        return handedOff(id)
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
