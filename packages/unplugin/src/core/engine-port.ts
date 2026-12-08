import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import getPort from 'get-port'
import {z} from 'zod'
import {concivStateDir} from '@conciv/home/state-dir'

export const CONCIV_DEFAULT_PORT = 24170

const PROJECT_PORT_SPREAD = 1000
const ServerStateSchema = z.object({port: z.number().int().min(1).max(65535)})

async function readServerState(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return undefined
  }
}

async function readRecordedPort(stateRoot: string): Promise<number | undefined> {
  const parsed = ServerStateSchema.safeParse(await readServerState(join(concivStateDir(stateRoot), 'server.json')))
  return parsed.success ? parsed.data.port : undefined
}

function projectPort(stateRoot: string): number {
  const digest = createHash('sha256').update(resolve(stateRoot)).digest()
  return CONCIV_DEFAULT_PORT + (digest.readUInt32BE(0) % PROJECT_PORT_SPREAD)
}

export async function preferredEnginePort(asked: number | undefined, stateRoot: string): Promise<number> {
  return asked ?? (await readRecordedPort(stateRoot)) ?? projectPort(stateRoot)
}

export async function chooseEnginePort(asked: number | undefined, stateRoot: string): Promise<number> {
  return getPort({port: await preferredEnginePort(asked, stateRoot)})
}
