import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {writeSmokePrompts} from './smoke-prompts.js'

const MAIN = fileURLToPath(new URL('../../../src/s01/driver/main.ts', import.meta.url))

export type SmokeRun = {status: number | null; stdout: string}

export function runSmokeCli(dir: string, runDir: string, flags: readonly string[]): SmokeRun {
  const ran = spawnSync(
    process.execPath,
    [MAIN, 'smoke', runDir, '--pin', 'claude-sonnet-5-5', '--prompts', writeSmokePrompts(dir), ...flags],
    {encoding: 'utf8', env: {...process.env, NAPL_BIN: ''}},
  )
  return {status: ran.status, stdout: ran.stdout}
}
