import {Effect} from 'effect'
import {parentPort} from 'node:worker_threads'
import type {Limits} from '@conciv/backend-app-api/core/image'
import * as PhotonNormalize from './photon-normalize.js'

export type Request = {
  readonly content: PhotonNormalize.Content
  readonly limits: Readonly<Limits>
}
export type Reply =
  | {readonly _tag: 'Ready'}
  | {readonly _tag: 'Done'; readonly result: PhotonNormalize.Result | PhotonNormalize.DecodeError}

function startWorker(port: NonNullable<typeof parentPort>) {
  void Effect.runPromise(PhotonNormalize.load).then((photon) => {
    port.on('message', (request: Request) => {
      port.postMessage({
        _tag: 'Done',
        result: Effect.runSync(
          PhotonNormalize.normalize(photon, request.content, request.limits).pipe(
            Effect.match({onSuccess: (result) => result, onFailure: (error) => error}),
          ),
        ),
      } satisfies Reply)
    })
    port.postMessage({_tag: 'Ready'} satisfies Reply)
  })
}

if (parentPort) startWorker(parentPort)
