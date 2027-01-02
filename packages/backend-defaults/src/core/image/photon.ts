import type {EvlogError} from 'evlog'
import {Log} from '@internal/log/effect'
import {Worker} from 'node:worker_threads'
import {Effect, Exit, Semaphore} from 'effect'
import {causeFrom, imageErrors} from '@conciv/errors'
import type {Reply, Request} from './photon-worker.js'
import * as PhotonNormalize from './photon-normalize.js'
import type {Content as ImageContent, Limits} from '@conciv/backend-app-api/core/image'

const WORKER_IDLE_MILLIS = 10_000

const isWorkerUnavailable = (error: EvlogError) => error.code === imageErrors.WORKER_UNAVAILABLE.code

function unavailable(cause: unknown) {
  return imageErrors.WORKER_UNAVAILABLE(causeFrom(cause))
}

function terminate(worker: Worker) {
  return Effect.tryPromise({try: () => worker.terminate(), catch: unavailable}).pipe(
    Effect.catch((cause) => Log.error('Stopping the image worker failed', {cause})),
    Effect.asVoid,
  )
}

export const spawnWorker = Effect.fn('Image.Photon.spawn')(function* (url?: URL) {
  return yield* Effect.uninterruptibleMask((restore) =>
    Effect.gen(function* () {
      const worker = yield* Effect.try({
        try: () => new Worker(url ?? new URL('./photon-worker.js', import.meta.url)),
        catch: unavailable,
      })
      const ready = Effect.callback<Worker, EvlogError>((resume) => {
        const clear = () => {
          worker.off('message', started).off('error', error).off('exit', exit)
        }
        const started = () => {
          clear()
          resume(Effect.succeed(worker))
        }
        const error = (cause: Error) => {
          clear()
          resume(Effect.fail(unavailable(cause)))
        }
        const exit = (code: number) => error(imageErrors.WORKER_EXITED({code}))
        worker.once('message', started).once('error', error).once('exit', exit)
        return Effect.sync(clear)
      })
      return yield* restore(ready).pipe(
        Effect.onExit((exit) => (Exit.isFailure(exit) ? terminate(worker) : Effect.void)),
      )
    }),
  )
})

const request = (worker: Worker, content: PhotonNormalize.Content, limits: Readonly<Limits>) =>
  Effect.callback<PhotonNormalize.Result | PhotonNormalize.DecodeError, EvlogError>((resume) => {
    const settle = (effect: Effect.Effect<PhotonNormalize.Result | PhotonNormalize.DecodeError, EvlogError>) => {
      cleanup()
      resume(effect)
    }
    const reply = (incoming: Reply) => {
      if (incoming._tag === 'Done') settle(Effect.succeed(incoming.result))
    }
    const error = (cause: Error) => settle(Effect.fail(imageErrors.WORKER_FAILED({reason: cause.message, cause})))
    const exit = (code: number) => settle(Effect.fail(imageErrors.WORKER_EXITED({code})))
    const cleanup = () => {
      worker.off('message', reply).off('messageerror', error).off('error', error).off('exit', exit)
      worker.unref()
    }
    worker.on('message', reply).on('messageerror', error).on('error', error).on('exit', exit)
    worker.ref()
    try {
      worker.postMessage({content, limits} satisfies Request)
    } catch (cause) {
      settle(Effect.fail(unavailable(cause)))
    }
    return Effect.sync(cleanup)
  })

export function makeWith(spawn: Effect.Effect<Worker, EvlogError>, idleMillis = WORKER_IDLE_MILLIS) {
  const permit = Semaphore.makeUnsafe(1)
  let current: Worker | undefined
  let idle: ReturnType<typeof setTimeout> | undefined
  let useWorker = true
  let closed = false

  const discard = (worker: Worker) => {
    if (current === worker) current = undefined
    void worker.terminate()
  }
  const track = (worker: Worker) =>
    Effect.sync(() => {
      current = worker
      worker.unref()
      const forget = () => {
        if (current === worker) current = undefined
      }
      worker.on('error', forget).once('exit', forget)
      return worker
    })
  const inWorker = (content: PhotonNormalize.Content, limits: Readonly<Limits>) =>
    Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        if (closed) return yield* Effect.fail(imageErrors.RESIZER_UNAVAILABLE())
        clearTimeout(idle)
        const worker = current ?? (yield* restore(spawn).pipe(Effect.flatMap(track)))
        return yield* restore(request(worker, content, limits)).pipe(
          Effect.onExit((exit) => {
            if (Exit.isFailure(exit)) {
              if (current === worker) current = undefined
              return terminate(worker)
            }
            return Effect.sync(() => {
              idle = setTimeout(() => discard(worker), idleMillis)
              idle.unref()
            })
          }),
        )
      }),
    ).pipe(permit.withPermits(1))
  const inProcess = (resource: string, content: PhotonNormalize.Content, limits: Readonly<Limits>) =>
    Effect.flatMap(PhotonNormalize.load, (loaded) =>
      PhotonNormalize.normalize(loaded, content, limits).pipe(
        Effect.mapError(({cause}) => imageErrors.DECODE_FAILED({resource, ...causeFrom(cause)})),
      ),
    )

  const normalize = Effect.fn('Image.Photon.normalize')(function* (
    resource: string,
    content: ImageContent & {readonly encoding: 'base64'},
    limits: Readonly<Limits>,
  ) {
    if (!PhotonNormalize.available) return yield* Effect.fail(imageErrors.RESIZER_UNAVAILABLE())
    const result = useWorker
      ? yield* inWorker(content, limits).pipe(
          Effect.catchIf(isWorkerUnavailable, (error) => {
            if (!useWorker) return inProcess(resource, content, limits)
            useWorker = false
            return Log.warn('photon worker unavailable, resizing images on the main thread', {
              code: error.code,
            }).pipe(Effect.andThen(inProcess(resource, content, limits)))
          }),
        )
      : yield* inProcess(resource, content, limits)
    switch (result._tag) {
      case 'Unchanged':
        return content
      case 'Content':
        return result.content
      case 'DecodeError':
        return yield* Effect.fail(imageErrors.DECODE_FAILED({resource, ...causeFrom(result.cause)}))
      case 'SizeError': {
        const {_tag, ...size} = result
        return yield* Effect.fail(imageErrors.TOO_LARGE({resource, ...size}))
      }
    }
  })
  const close = permit.withPermits(1)(
    Effect.suspend(() => {
      closed = true
      clearTimeout(idle)
      const held = current
      current = undefined
      return held ? terminate(held) : Effect.void
    }),
  )
  return Object.assign(normalize, {close})
}

export const make = Effect.acquireRelease(
  Effect.sync(() => makeWith(spawnWorker())),
  (adapter) => adapter.close,
)
