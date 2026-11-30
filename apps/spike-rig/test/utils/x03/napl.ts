import {existsSync} from 'node:fs'
import {z} from 'zod'
import {fileURLToPath} from 'node:url'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {ReplayEnv} from '../../../src/x03/replay.js'

const OVERLAY_PACKAGE_DIR = fileURLToPath(new URL('../../../../../packages/overlay', import.meta.url))

function requireNaplBin(): string {
  const bin = process.env.NAPL_BIN ?? ''
  if (!existsSync(bin))
    throw new Error(`NAPL_BIN missing: set it to the absolute path of a built napl binary (got ${bin})`)
  return bin
}

export function replayEnv(): ReplayEnv {
  return {bin: requireNaplBin(), root: tempDir('replay-'), overlayPackageDir: OVERLAY_PACKAGE_DIR}
}

export const ResultSchema = z.looseObject({
  spike: z.string(),
  stage: z.string(),
  exit: z.string(),
  notes: z.string(),
  predicates: z.array(z.looseObject({value: z.number().nullable()})),
})
