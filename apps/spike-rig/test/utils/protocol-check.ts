import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {expect} from 'vitest'

export type Outcome = {code: number | null; out: string}

export type Expectation = {line?: string; match?: RegExp; notMatch?: RegExp}

export type CheckRow = {
  name: string
  run: () => Outcome
  code?: number
  notCode?: number
  expects: Expectation[]
}

export function fixturePath(name: string): string {
  return fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url))
}

export function runScript(script: string, args: string[] = [], input?: string): Outcome {
  const path = fileURLToPath(new URL(`../../scripts/${script}.ts`, import.meta.url))
  const result = spawnSync(process.execPath, [path, ...args], {input, encoding: 'utf8'})
  return {code: result.status, out: result.stdout}
}

function lineStarting(out: string, prefix: string): string {
  return out.split('\n').find((candidate) => candidate.startsWith(prefix)) ?? ''
}

export function assertCheckRow(row: CheckRow): void {
  const {code, out} = row.run()
  if (row.code !== undefined) expect(code).toBe(row.code)
  if (row.notCode !== undefined) expect(code).not.toBe(row.notCode)
  for (const {line, match, notMatch} of row.expects) {
    const text = line === undefined ? out : lineStarting(out, line)
    if (match !== undefined) expect(text).toMatch(match)
    if (notMatch !== undefined) expect(text).not.toMatch(notMatch)
  }
}

export function named(group: string, rows: CheckRow[]): CheckRow[] {
  return rows.map((row) => ({...row, name: `${group}: ${row.name}`}))
}
