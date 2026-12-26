import {Effect, FileSystem} from 'effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {savePrivateFile} from '@conciv/home/state-dir'
import {causeFrom, engineErrors, engineRuntimeErrors} from '@conciv/errors'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {z} from 'zod'

const FILE_NAME = 'dev-endpoint.json'

export const DevEndpointSchema = z.object({
  apiBase: z.string().min(1),
  token: z.string().nullable(),
  pid: z.number().int().positive(),
})

export type DevEndpoint = z.infer<typeof DevEndpointSchema>

export function defaultDevEndpointDir(): string {
  return join(homedir(), '.conciv')
}

function endpointPath(dir: string): string {
  return join(dir, FILE_NAME)
}

export const writePrivateFile = (path: string, contents: string) =>
  savePrivateFile(path, contents).pipe(Effect.provide(NodeFileSystem.layer))

export const writeDevEndpoint = Effect.fn('core.writeDevEndpoint')(function* (dir: string, endpoint: DevEndpoint) {
  const parsed = yield* Effect.try({
    try: () => DevEndpointSchema.parse(endpoint),
    catch: (cause) => engineErrors.PRIVATE_FILE_FAILED(causeFrom(cause)),
  })
  yield* writePrivateFile(endpointPath(dir), JSON.stringify(parsed))
})

const endpointFailure = (cause: unknown) => engineRuntimeErrors.ENDPOINT_UNAVAILABLE(causeFrom(cause))
export const readDevEndpoint = Effect.fn('core.readDevEndpoint')(function* (dir: string) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(endpointPath(dir)).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === 'NotFound',
      () => Effect.succeed(null),
    ),
    Effect.mapError(endpointFailure),
  )
  if (text === null) return null
  return yield* Effect.try({try: () => DevEndpointSchema.parse(JSON.parse(text)), catch: endpointFailure})
}, Effect.provide(NodeFileSystem.layer))

export const removeDevEndpoint = Effect.fn('core.removeDevEndpoint')(function* (dir: string, pid: number) {
  const current = yield* readDevEndpoint(dir)
  if (current?.pid !== pid) return
  const fs = yield* FileSystem.FileSystem
  yield* fs.remove(endpointPath(dir), {force: true}).pipe(Effect.mapError(endpointFailure))
}, Effect.provide(NodeFileSystem.layer))
