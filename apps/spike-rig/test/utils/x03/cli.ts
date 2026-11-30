import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {runX03} from '../../../src/x03/cli.js'

const MAIN = fileURLToPath(new URL('../../../src/x03/main.ts', import.meta.url))

export type CliOutcome = {code: number | null; out: string; err: string}

export function spawnCli(args: readonly string[], env: Record<string, string> = {}): CliOutcome {
  const result = spawnSync(process.execPath, [MAIN, ...args], {encoding: 'utf8', env: {...process.env, ...env}})
  return {code: result.status, out: result.stdout, err: result.stderr}
}

export async function callCli(args: readonly string[], now?: Date): Promise<CliOutcome> {
  const outcome = {out: '', err: ''}
  const code = await runX03(
    args,
    {
      out: (text) => {
        outcome.out += text
      },
      err: (text) => {
        outcome.err += text
      },
    },
    now,
  )
  return {code, ...outcome}
}
