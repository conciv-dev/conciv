import type {EvlogError} from 'evlog'
import {engineErrors} from '@conciv/errors'
import {Cause, Effect, Queue, Stream} from 'effect'
import type {SessionId} from '@conciv/types/chat-types'
import type {ChatPlane} from '../../index.js'
import {sessionRunEvent, type ChatEvent} from '@conciv/types/chat-event-types'
import type {SessionPrimitives} from './primitives.js'
import {readMirroredCall, type OutsideCalls} from './outside-calls.js'
import type {CoreRuntime, SessionScope} from './scope-types.js'

export type CoreRuntimeDeps = {
  primitives: SessionPrimitives
  plane: ChatPlane
  interruptIdle: (sessionId: SessionId, stopped: boolean) => Effect.Effect<boolean>
  cancelCodeModeJobs: (sessionId: SessionId) => Effect.Effect<boolean, EvlogError>
  outsideCalls: OutsideCalls
}

function makeSessionScope(deps: CoreRuntimeDeps, id: SessionId): SessionScope {
  const {stream} = deps.primitives
  return {
    id,
    stream: {
      publish: (chunk) => stream.publish(id, chunk),
      listen: (onChunk) => stream.listen(id, onChunk),
      events: () => Stream.unwrap(caughtUpThenLive(deps, id)),
    },
    asks: {ui: () => deps.plane.askUi(id)},
    history: {
      messages: () => deps.plane.history(id),
      hydrate: (window) => deps.plane.hydrate(id, window),
    },
    run: {
      stop: Effect.fn('core.sessions.stop')(function* (
        runIds?: readonly string[],
      ): Effect.fn.Return<{ok: true; stopped: boolean}, EvlogError> {
        const outside = (runIds ?? []).flatMap((runId) => readMirroredCall(runId) ?? [])
        if (outside.length > 0 && outside.length === runIds?.length)
          return {ok: true, stopped: yield* deps.outsideCalls.stop(id, outside)}
        const mirrored = outside.length > 0 && (yield* deps.outsideCalls.stop(id, outside))
        const {stopped} = yield* deps.plane.stop(
          id,
          runIds?.filter((runId) => readMirroredCall(runId) === null),
        )
        const interrupted = yield* deps.interruptIdle(id, stopped)
        const cancelled = yield* deps.cancelCodeModeJobs(id)
        return {ok: true, stopped: mirrored || stopped || interrupted || cancelled}
      }, Effect.uninterruptible),
      compact: () => deps.interruptIdle(id, true).pipe(Effect.andThen(deps.plane.compact(id))),
      live: () => deps.plane.live(id),
      record: (chunks) => deps.plane.record(id, chunks),
    },
  }
}

const caughtUpThenLive = Effect.fn('core.sessions.subscribe')(function* (deps: CoreRuntimeDeps, id: SessionId) {
  const queue = yield* Queue.dropping<ChatEvent, EvlogError>(512)
  yield* Effect.acquireRelease(
    Effect.sync(() =>
      deps.primitives.stream.listen(id, (event) => {
        if (!Queue.offerUnsafe(queue, event)) Queue.failCauseUnsafe(queue, Cause.fail(engineErrors.SLOW_CONSUMER()))
      }),
    ),
    (unlisten) => Effect.sync(unlisten).pipe(Effect.andThen(Queue.shutdown(queue))),
  )
  const caught = [...(yield* deps.plane.catchUp(id)), ...(yield* deps.outsideCalls.running(id))]
  return Stream.fromIterable(caught).pipe(
    Stream.concat(
      Stream.fromQueue(queue).pipe(
        Stream.zipWithIndex,
        Stream.filter(([event, index]) => index !== 0 || !announcedAgain(event, caught)),
        Stream.map(([event]) => event),
      ),
    ),
  )
})

function announcedAgain(event: ChatEvent, caught: ChatEvent[]): boolean {
  const runId = sessionRunEvent.parse(event)?.runId
  return runId !== undefined && caught.some((missed) => sessionRunEvent.parse(missed)?.runId === runId)
}

export function makeCoreRuntime(deps: CoreRuntimeDeps): CoreRuntime {
  return {forSession: (id) => makeSessionScope(deps, id)}
}
