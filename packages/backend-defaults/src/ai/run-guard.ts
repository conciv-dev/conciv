import {EventType} from '@tanstack/ai'
import {Log} from '@internal/log/effect'
import {Cause, Effect, Stream} from 'effect'
import {aborted} from '../engine/lib/aborted.js'
import type {TextAdapter} from '@conciv/harness/adapters'
import type {EngineRuntime} from '../engine/lib/logging.js'
import type {ChatEvent} from '@conciv/types/chat-event-types'
import {catalogError, causeFrom, engineRuntimeErrors} from '@conciv/errors'

export type RunGuard = {
  runtime: EngineRuntime
  ended: AbortSignal
  stopped: AbortSignal
  startMs: number
  firstOutputMs: number
  closeMs: number
  onNotStarted: () => void
  onSilence: () => void
  stop: () => void
}

type Watch = {phase: 'starting' | 'silent' | 'speaking'; disarm: () => void}

const SPEAKING: Watch = {phase: 'speaking', disarm: () => undefined}

function isHarnessOutput(chunk: ChatEvent): boolean {
  return chunk.type !== EventType.RUN_STARTED && chunk.type !== EventType.CUSTOM
}

function armed(phase: Watch['phase'], ms: number, fire: () => void): Watch {
  const timeout = AbortSignal.timeout(ms)
  timeout.addEventListener('abort', fire, {once: true})
  return {phase, disarm: () => timeout.removeEventListener('abort', fire)}
}

function advanced(watch: Watch, chunk: ChatEvent, guard: RunGuard): Watch {
  if (watch.phase === 'speaking') return watch
  if (isHarnessOutput(chunk)) {
    watch.disarm()
    return SPEAKING
  }
  if (watch.phase === 'silent' || chunk.type !== EventType.RUN_STARTED) return watch
  watch.disarm()
  return armed('silent', guard.firstOutputMs, guard.onSilence)
}

const closeAdapter = Effect.fnUntraced(function* (iterator: AsyncIterator<ChatEvent>, guard: RunGuard) {
  const close = iterator.return?.bind(iterator)
  if (!close) return
  yield* Effect.tryPromise({
    try: () => close(),
    catch: (cause) => catalogError(cause) ?? engineRuntimeErrors.ADAPTER_CLOSE_FAILED(causeFrom(cause)),
  }).pipe(
    Effect.withSpan('ChatServer.closeAdapter'),
    Effect.timeoutOrElse({
      duration: guard.closeMs,
      orElse: () => Log.error('[ai] the adapter stream did not close in time', {closeMs: guard.closeMs}),
    }),
    Effect.catch((cause) => Log.error('[ai] closing the adapter stream failed', {cause})),
  )
})

function guarded(start: () => AsyncIterable<ChatEvent>, guard: RunGuard): AsyncIterable<ChatEvent> {
  const failed = (cause: unknown) =>
    cause instanceof Error && 'code' in cause && typeof cause.code === 'string' && cause.code
      ? cause
      : engineRuntimeErrors.ADAPTER_STREAM_FAILED(causeFrom(cause))
  const stream = Stream.unwrap(
    Effect.gen(function* () {
      if (guard.ended.aborted) {
        yield* Effect.addFinalizer(() => Effect.sync(guard.stop))
        const ending: ChatEvent = guard.ended.reason
        return Stream.make(ending)
      }
      if (guard.stopped.aborted) return Stream.empty
      const iterator = yield* Effect.acquireRelease(
        Effect.try({try: () => start()[Symbol.asyncIterator](), catch: failed}),
        (current) => closeAdapter(current, guard),
      )
      let watch = armed('starting', guard.startMs, guard.onNotStarted)
      yield* Effect.addFinalizer(() => Effect.sync(() => watch.disarm()))
      let ended = false
      yield* Effect.addFinalizer(() => (ended ? Effect.sync(guard.stop) : Effect.void))
      const finish = aborted(guard.stopped).pipe(Effect.andThen(() => Cause.done()))
      const ending = aborted(guard.ended).pipe(
        Effect.map((): IteratorResult<ChatEvent> => ({done: false, value: guard.ended.reason})),
      )
      return Stream.fromEffectRepeat(
        Effect.suspend(() => {
          if (ended) return Cause.done()
          if (guard.ended.aborted) {
            ended = true
            return Effect.succeed<ChatEvent>(guard.ended.reason)
          }
          if (guard.stopped.aborted) return Cause.done()
          return Effect.tryPromise({try: () => iterator.next(), catch: failed}).pipe(
            Effect.raceFirst(ending),
            Effect.raceFirst(finish),
            Effect.flatMap((step) => {
              if (step.done) return Cause.done()
              if (guard.ended.aborted && step.value === guard.ended.reason) ended = true
              else watch = advanced(watch, step.value, guard)
              return Effect.succeed(step.value)
            }),
          )
        }),
      )
    }),
  )
  return guard.runtime.runSyncInCurrentUnit(Stream.toAsyncIterableEffect(stream))
}

export function guardedAdapter(adapter: TextAdapter, guard: RunGuard): TextAdapter {
  const chatStream: TextAdapter['chatStream'] = (options) => guarded(() => adapter.chatStream(options), guard)
  return new Proxy(adapter, {
    get: (target, key, receiver) => (key === 'chatStream' ? chatStream : Reflect.get(target, key, receiver)),
  })
}
