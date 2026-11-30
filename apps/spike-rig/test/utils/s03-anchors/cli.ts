import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {buildAuditSheet} from '../../../src/s03/anchors/audit.js'
import {parseJsonl, type ReresolveRecord} from '../../../src/s03/anchors/records.js'

const CLI = fileURLToPath(new URL('../../../src/s03/anchors/cli.ts', import.meta.url))
const FIXTURES = fileURLToPath(new URL('../../../fixtures/s03-anchors/', import.meta.url))

export type CliOutcome = {code: number | null; stdout: string; stderr: string}

export function fixture(...parts: string[]): string {
  return `${FIXTURES}${parts.join('/')}`
}

export function runCli(args: string[], env: NodeJS.ProcessEnv = process.env): CliOutcome {
  const result = spawnSync(process.execPath, [CLI, ...args], {encoding: 'utf8', env})
  return {code: result.status, stdout: result.stdout, stderr: result.stderr}
}

export function readRecords(file: string): ReresolveRecord[] {
  return parseJsonl(readFileSync(file, 'utf8'))
}

export function readSheet(records: readonly ReresolveRecord[], seed: number): string {
  const outcome = buildAuditSheet(records, seed)
  if (outcome.kind !== 'sheet') throw new Error(outcome.reason)
  return outcome.csv
}

export function readRows(csv: string): string[][] {
  return csv
    .trimEnd()
    .split('\n')
    .slice(1)
    .map((line) => line.split(','))
}
