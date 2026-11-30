import {spawnSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const MAIN = fileURLToPath(new URL('../../../src/s01/driver/main.ts', import.meta.url))

export type SmokeRun = {status: number | null; stdout: string}

function writeSmokePrompts(dir: string): string {
  const path = join(dir, 'smoke-v1.jsonl')
  const prompt = {
    v: 1,
    promptId: 'v1-t01',
    variantId: 'v1',
    turnIndex: 1,
    siteKey: 'bbc.com',
    text: 'Hide the cookie banner.',
  }
  writeFileSync(path, `${JSON.stringify(prompt)}\n`)
  return path
}

export function runSmokeCli(dir: string, runDir: string, flags: readonly string[]): SmokeRun {
  const ran = spawnSync(
    process.execPath,
    [MAIN, 'smoke', runDir, '--pin', 'claude-sonnet-5-5', '--prompts', writeSmokePrompts(dir), ...flags],
    {encoding: 'utf8', env: {...process.env, NAPL_BIN: ''}},
  )
  return {status: ran.status, stdout: ran.stdout}
}
