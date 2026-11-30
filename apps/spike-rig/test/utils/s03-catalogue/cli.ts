import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

export const FIXTURES = fileURLToPath(new URL('../../../fixtures/s03-catalogue/', import.meta.url))

const CLI = fileURLToPath(new URL('../../../src/s03/catalogue/cli.ts', import.meta.url))

export function runCli(args: readonly string[]): {status: number | null; stdout: string; stderr: string} {
  const {status, stdout, stderr} = spawnSync(process.execPath, [CLI, ...args], {encoding: 'utf8'})
  return {status, stdout, stderr}
}
