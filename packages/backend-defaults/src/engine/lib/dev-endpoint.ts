import {Effect} from 'effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {savePrivateFile} from '@conciv/home/state-dir'
import {causeFrom, engineErrors} from '@conciv/errors'
import {readFile, rm} from 'node:fs/promises'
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

export async function readDevEndpoint(dir: string): Promise<DevEndpoint | null> {
  try {
    const raw = await readFile(endpointPath(dir), 'utf8')
    const parsed = DevEndpointSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export async function removeDevEndpoint(dir: string, pid: number): Promise<void> {
  const current = await readDevEndpoint(dir)
  if (current && current.pid !== pid) return
  await rm(endpointPath(dir), {force: true})
}
