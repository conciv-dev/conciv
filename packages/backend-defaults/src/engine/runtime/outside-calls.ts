import {Effect, Exit, Fiber, FiberMap, type Scope} from 'effect'
import type {ChatEvent} from '@conciv/types/chat-event-types'
import type {SessionId} from '@conciv/types/chat-types'
import type {EngineRuntime} from '../lib/logging.js'

const MIRROR_RUN_PREFIX = 'mirror-'

export type OutsideCallKey = {
  readonly sessionId: SessionId
  readonly callId: string
  readonly running: () => ChatEvent
}

export type OutsideCalls = {
  run: <A, E, R>(key: OutsideCallKey, call: Effect.Effect<A, E, R>) => Effect.Effect<Exit.Exit<A, E>, never, R>
  stop: (sessionId: SessionId, callIds: readonly string[]) => Effect.Effect<boolean>
  running: (sessionId: SessionId) => Effect.Effect<ChatEvent[]>
}

export function mirrorRunId(callId: string): string {
  return `${MIRROR_RUN_PREFIX}${callId}`
}

export function readMirroredCall(runId: string): string | null {
  return runId.startsWith(MIRROR_RUN_PREFIX) ? runId.slice(MIRROR_RUN_PREFIX.length) : null
}

export function readHeldExit<A, E, F>(held: Exit.Exit<Exit.Exit<A, E>, F>): Exit.Exit<A, E | F> {
  return Exit.isSuccess(held) ? held.value : Exit.failCause(held.cause)
}

export function runOutsideCall<A, E>(
  runtime: EngineRuntime,
  calls: OutsideCalls,
  key: OutsideCallKey,
  call: Effect.Effect<A, E>,
  signal: AbortSignal,
): Promise<Exit.Exit<A, E>> {
  return runtime.runUnitExit('outside.call', calls.run(key, call), {signal}).then(readHeldExit)
}

export const makeOutsideCalls: Effect.Effect<OutsideCalls, never, Scope.Scope> = Effect.gen(function* () {
  const calls = yield* FiberMap.make<OutsideCallKey>()
  const entries = (sessionId: SessionId) => [...calls].filter(([key]) => key.sessionId === sessionId)
  return {
    run: (key, call) =>
      FiberMap.run(calls, key, call).pipe(
        Effect.flatMap((fiber) => Fiber.await(fiber).pipe(Effect.onInterrupt(() => Fiber.interrupt(fiber)))),
      ),
    stop: (sessionId, callIds) =>
      Effect.suspend(() => {
        const stopped = entries(sessionId).filter(([key]) => callIds.includes(key.callId))
        return Effect.forEach(stopped, ([, fiber]) => Fiber.interrupt(fiber), {discard: true}).pipe(
          Effect.as(stopped.length > 0),
        )
      }),
    running: (sessionId) => Effect.sync(() => entries(sessionId).map(([key]) => key.running())),
  }
})
