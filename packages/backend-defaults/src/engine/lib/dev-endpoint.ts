import {readFile, rm} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {z} from 'zod'
import {writePrivateFile} from '@conciv/home/private-file'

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

export async function writeDevEndpoint(dir: string, endpoint: DevEndpoint): Promise<void> {
  await writePrivateFile(endpointPath(dir), JSON.stringify(DevEndpointSchema.parse(endpoint)))
}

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
