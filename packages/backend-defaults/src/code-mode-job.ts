import {causeFrom, engineErrors, engineRuntimeErrors} from '@conciv/errors'
import {EvlogError} from 'evlog'
import {
  Cause,
  Clock,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Option,
  Queue,
  Ref,
  Scope,
  Stream,
  SubscriptionRef,
} from 'effect'
import {omit} from 'es-toolkit'
import {z} from 'zod'
import type {SessionId} from '@conciv/types/chat-types'
import type {CodeModeProgram} from '@conciv/types/chat-event-types'
import type {Maker} from '@conciv/protocol/schema/identifier'
import * as Job from '@conciv/backend-app-api/core/job'
import {deliver, ownedBy} from '@conciv/backend-app-api/core/job/deliver'
import type {Caller} from '@conciv/protocol/schema/tool'
import {
  isProgramEventName,
  readProgramEvent,
  startProgram,
  transitionCalls,
  type ProgramEnd,
  type ProgramEvent,
} from './codemode/program.js'
import {Log} from '@internal/log'
import {unit} from '@internal/log/server'

export const CODE_MODE_HAND_OFF = Duration.seconds(10)

const STOP_SETTLE = Duration.seconds(2)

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

export type ProgramEmit = (program: CodeModeProgram) => void

export type CodeModeWait = (
  sessionID: SessionId,
  ids: readonly string[] | undefined,
  caller: Caller,
  emit: ProgramEmit | null,
) => Promise<WaitedJob[]>

export type ProgramSink = (name: string, value: unknown) => boolean

export type CodeModeOutcome = {text: string; failed: boolean}

export type CodeModeJobInput<Value> = {
  sessionID: SessionId
  caller: Caller
  callId: string | null
  signal?: AbortSignal
  run: (signal: AbortSignal, report: ProgramSink) => Promise<Value>
  outcome: (value: Value) => CodeModeOutcome
  handedOff: (id: string) => Value
  stopped: () => Value
  named: (value: Value, id: string) => Value
  emit: ProgramEmit | null
}

export type CodeModeJob = <Value>(input: CodeModeJobInput<Value>) => Promise<Value>

function waitInput(id: string, session: SessionId | null) {
  return {tool: WAIT_JOBS_TOOL_NAME, input: session === null ? {jobs: [id]} : {jobs: [id], session}}
}

export function handedOffReply(id: string, session: SessionId | null = null) {
  return {job: id, status: 'running', wait: waitInput(id, session)}
}

export function waitedReply(waited: readonly WaitedJob[], session: SessionId | null = null) {
  return {
    jobs: waited.map((job) =>
      job.status === 'running'
        ? {job: job.id, status: job.status, wait: waitInput(job.id, session)}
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

type LiveProgram = {
  readonly sessionID: SessionId
  readonly program: SubscriptionRef.SubscriptionRef<CodeModeProgram>
  readonly saver: Fiber.Fiber<void>
}

type ProgramSave = (sessionID: SessionId, program: CodeModeProgram) => Promise<void>

export type CodeModePrograms = {
  readonly live: Ref.Ref<Readonly<Record<string, LiveProgram>>>
  readonly save: ProgramSave
  readonly stop: Effect.Effect<void>
  readonly scope: Scope.Scope
}

const storeStopped = (store: ProgramSave, at: number) => (live: LiveProgram) =>
  Fiber.interrupt(live.saver).pipe(
    Effect.andThen(
      SubscriptionRef.updateAndGet(live.program, (row) =>
        transitionCalls(row, {type: 'ended', status: 'cancelled', at}),
      ),
    ),
    Effect.flatMap((row) =>
      Effect.tryPromise({
        try: () => store(live.sessionID, row),
        catch: (cause: unknown) =>
          EvlogError.isEvlogError(cause) && cause.code
            ? cause
            : engineErrors.PROGRAM_SAVE_FAILED({step: 'save the stopped program', ...causeFrom(cause)}),
      }),
    ),
    Effect.catchCause((cause) => Log.warn('A Code Mode program could not store its row at engine stop', {cause})),
  )

export const makeCodeModePrograms = Effect.fn('CodeModePrograms.make')(function* (
  save: ProgramSave,
  store: ProgramSave,
) {
  const live = yield* Ref.make<Readonly<Record<string, LiveProgram>>>({})
  const stop = Effect.all([Ref.get(live), Clock.currentTimeMillis]).pipe(
    Effect.flatMap(([programs, at]) =>
      Effect.forEach(Object.values(programs), storeStopped(store, at), {concurrency: 'unbounded', discard: true}),
    ),
  )
  yield* Effect.addFinalizer(() => stop)
  return {live, save, stop, scope: yield* Scope.Scope} satisfies CodeModePrograms
})

export const liveProgramJobs = (programs: CodeModePrograms) =>
  Ref.get(programs.live).pipe(Effect.map((live): ReadonlySet<string> => new Set(Object.keys(live))))

const emitted = (emit: ProgramEmit) => (program: CodeModeProgram) => Effect.sync(() => emit(program))

const followProgram = Effect.fnUntraced(function* (programs: CodeModePrograms, id: string, emit: ProgramEmit | null) {
  const program = (yield* Ref.get(programs.live))[id]?.program
  if (emit === null || program === undefined) return
  yield* SubscriptionRef.changes(program).pipe(Stream.runForEach(emitted(emit)), Effect.forkScoped)
})

const emitSettled = Effect.fnUntraced(function* (programs: CodeModePrograms, id: string, emit: ProgramEmit | null) {
  const program = (yield* Ref.get(programs.live))[id]?.program
  if (emit === null || program === undefined) return
  yield* Effect.flatMap(SubscriptionRef.get(program), emitted(emit))
})

const waitJob = Effect.fn('CodeModeJob.waitJob')(function* (jobs: Job.Interface, id: string, waitMs: number) {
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

const waitFollowing = (
  jobs: Job.Interface,
  programs: CodeModePrograms,
  id: string,
  waitMs: number,
  emit: ProgramEmit | null,
) =>
  Effect.scoped(
    followProgram(programs, id, emit).pipe(
      Effect.andThen(waitJob(jobs, id, waitMs)),
      Effect.tap(() => emitSettled(programs, id, emit)),
    ),
  )

export const waitSessionJobs = Effect.fn('CodeModeJob.waitSession')(function* (
  sessionID: SessionId,
  ids: readonly string[] | undefined,
  waitMs: number,
  caller: Caller,
  programs: CodeModePrograms,
  emit: ProgramEmit | null,
) {
  const jobs = yield* Job.Service
  const owned = (yield* jobs.pendingBackground).flatMap((row) =>
    (row.recovery.kind === 'codemode' || row.recovery.kind === 'page-queue') &&
    row.recovery.sessionID === sessionID &&
    ownedBy(row.recovery, caller)
      ? [row.id]
      : [],
  )
  const asked = ids === undefined ? owned : ids.filter((id) => owned.includes(id))
  const waited = yield* Effect.forEach(asked, (id) => waitFollowing(jobs, programs, id, waitMs, emit), {
    concurrency: 'unbounded',
  })
  return waited.flat()
})

function exitEnd<Value>(exit: Exit.Exit<Value, EvlogError>, outcome: (value: Value) => CodeModeOutcome): ProgramEnd {
  if (Exit.isSuccess(exit)) return outcome(exit.value).failed ? 'failed' : 'succeeded'
  return Cause.hasInterruptsOnly(exit.cause) ? 'cancelled' : 'failed'
}

function programSink(events: Queue.Queue<ProgramEvent, Cause.Done>, clock: Clock.Clock): ProgramSink {
  return (name, value) => {
    if (!isProgramEventName(name)) return false
    const event = readProgramEvent(name, value, clock.currentTimeMillisUnsafe())
    if (event !== null) Queue.offerUnsafe(events, event)
    return true
  }
}

export function runCodeModeJob<Value>(ids: Maker, programs: CodeModePrograms, input: CodeModeJobInput<Value>) {
  return Effect.gen(function* () {
    const jobs = yield* Job.Service
    const id = `cm_${ids.ascending()}`
    const sessionID = input.sessionID
    const result = yield* Deferred.make<Value, EvlogError>()
    const program = yield* SubscriptionRef.make(startProgram(id, input.callId, input.caller.origin))
    const ended = yield* Deferred.make<void>()
    const saveRow = (row: CodeModeProgram) =>
      Effect.tryPromise({
        try: () => programs.save(sessionID, row),
        catch: (cause: unknown) =>
          EvlogError.isEvlogError(cause) && cause.code
            ? cause
            : engineErrors.PROGRAM_SAVE_FAILED({step: 'save the program', ...causeFrom(cause)}),
      }).pipe(
        Effect.uninterruptible,
        Effect.catchCause((cause) => Log.warn('a Code Mode script could not save its row', {programId: id, cause})),
      )
    const saver = yield* SubscriptionRef.changes(program).pipe(
      Stream.buffer({capacity: 1, strategy: 'sliding'}),
      Stream.interruptWhen(Deferred.await(ended)),
      Stream.runForEach(saveRow),
      Effect.andThen(SubscriptionRef.get(program)),
      Effect.flatMap(saveRow),
      Effect.ensuring(Ref.update(programs.live, (live) => omit(live, [id]))),
      Effect.forkDetach,
    )
    yield* Ref.update(programs.live, (live) => ({...live, [id]: {sessionID, program, saver}}))
    const events = yield* Queue.unbounded<ProgramEvent, Cause.Done>()
    const settled = Deferred.await(result).pipe(
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause) ? Effect.succeed(input.stopped()) : Effect.failCause(cause),
      ),
    )
    const folded = (fold: Fiber.Fiber<void>, exit: Exit.Exit<Value, EvlogError>) =>
      Clock.currentTimeMillis.pipe(
        Effect.flatMap((at) => Queue.offer(events, {type: 'ended', status: exitEnd(exit, input.outcome), at})),
        Effect.andThen(Queue.end(events)),
        Effect.andThen(Fiber.join(fold)),
        Effect.andThen(Deferred.succeed(ended, undefined)),
        Effect.andThen(Deferred.done(result, exit)),
      )
    const run = Effect.gen(function* () {
      const fold = yield* Stream.fromQueue(events).pipe(
        Stream.runForEach((event) => SubscriptionRef.update(program, (current) => transitionCalls(current, event))),
        Effect.forkChild,
      )
      const clock = yield* Clock.Clock
      const exited = yield* Deferred.make<void>()
      const stopping = Deferred.await(exited).pipe(
        Effect.timeoutOrElse({
          duration: STOP_SETTLE,
          orElse: () => Log.warn('The Code Mode program did not stop before the deadline', {programId: id}),
        }),
      )
      return yield* Effect.tryPromise({
        try: (signal) =>
          input.run(signal, programSink(events, clock)).finally(() => Deferred.doneUnsafe(exited, Effect.void)),
        catch: (cause: unknown) =>
          EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.PROGRAM_RUN_FAILED(causeFrom(cause)),
      }).pipe(
        Effect.onInterrupt(() => stopping),
        Effect.interruptible,
        Effect.onExit((exit) => folded(fold, exit)),
      )
    }).pipe(
      Effect.withSpan('CodeModeJob.run'),
      Effect.flatMap((value) => {
        const outcome = input.outcome(value)
        return outcome.failed
          ? Effect.fail(engineRuntimeErrors.PROGRAM_FAILED({detail: outcome.text}))
          : Effect.succeed(outcome.text)
      }),
    )
    const emitLive = (emit: ProgramEmit | null) =>
      emit === null
        ? Effect.void
        : SubscriptionRef.changes(program).pipe(Stream.runForEach(emitted(emit)), Effect.forkScoped, Effect.asVoid)
    const emitLast = (emit: ProgramEmit | null) =>
      emit === null ? Effect.void : Effect.flatMap(SubscriptionRef.get(program), emitted(emit))
    const answered = yield* Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        yield* jobs.start({
          id,
          type: 'codemode',
          title: 'Code Mode script',
          metadata: {toolCallId: input.callId, origin: input.caller.origin},
          recovery: {kind: 'codemode', sessionID, jobID: id, caller: input.caller},
          run,
          cancel: Deferred.interrupt(result).pipe(Effect.asVoid),
        })
        yield* emitLive(input.emit)
        const blocked = yield* restore(jobs.block({id, sessionID}).pipe(Effect.timeoutOption(CODE_MODE_HAND_OFF))).pipe(
          Effect.onInterrupt(() => jobs.cancel(id)),
        )
        if (Option.isSome(blocked)) return yield* restore(settled).pipe(Effect.onInterrupt(() => jobs.cancel(id)))
        const job = yield* jobs.background(id)
        if (job?.notificationID === undefined) return yield* settled
        yield* deliver(id, sessionID, (info) => Effect.succeed(notice(info))).pipe(
          Effect.catchCause((cause) =>
            Log.warn('a Code Mode script could not reach its session', {programId: id, cause}),
          ),
          unit('job.deliver', {fields: {jobId: id}}),
          Effect.forkIn(programs.scope),
        )
        return input.handedOff(id)
      }),
    ).pipe(Effect.ensuring(emitLast(input.emit)), Effect.scoped)
    return input.named(answered, id)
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
