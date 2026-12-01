import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {runScript, type CheckRow, type Expectation, type Outcome} from './protocol-check.js'

export type Measurement = {[key: string]: unknown}

const PAIRS: [string, string, string][] = [
  ['v1', 'bbc.com', 'theguardian.com'],
  ['v2', 'npr.org', 'apnews.com'],
  ['v3', 'plausible.io', 'grafana.org'],
  ['v4', 'todoist.com', 'trello.com'],
  ['v5', 'allbirds.com', 'colourpop.com'],
  ['v6', 'nopcommerce.com', 'softwaretestingboard.com'],
]

export const VACUOUS = {originalVsUnmodified: 0, emptyVsOriginal: 0}

export function good(pin: string, variantId: string, siteKey: string): Measurement {
  return {
    pin,
    variantId,
    siteKey,
    noiseFloor: 0.0004,
    originalVsUnmodified: 0.3,
    emptyVsOriginal: 0.3,
    regeneratedVsOriginal: 0.004,
  }
}

export function everySite(pin: string): Measurement[] {
  return PAIRS.flatMap(([variantId, first, second]) => [good(pin, variantId, first), good(pin, variantId, second)])
}

export function change(records: Measurement[], variantId: string, siteKey: string, patch: Measurement): Measurement[] {
  return records.map((record) =>
    record.variantId === variantId && record.siteKey === siteKey ? {...record, ...patch} : record,
  )
}

export function runRebase(records: Measurement[] | string): Outcome {
  const path = join(tempDir('rebase-'), 'measurements.json')
  writeFileSync(path, typeof records === 'string' ? records : JSON.stringify({v: 1, records}))
  return runScript('rebase-check', [path])
}

export function pinLine(pin: string): string {
  return `${pin} (d) `
}

export function variantLine(variantId: string, pin = 'A'): string {
  return `${pin} ${variantId} `
}

export function scoreRow(
  name: string,
  records: () => Measurement[],
  expects: Expectation[],
  rest: Pick<CheckRow, 'code' | 'notCode'> = {},
): CheckRow {
  return {name, run: () => runRebase(records()), expects, ...rest}
}

export function siteRow(
  name: string,
  patch: Measurement,
  match: RegExp,
  variantId = 'v1',
  siteKey = 'bbc.com',
): CheckRow {
  return scoreRow(name, () => change(everySite('A'), variantId, siteKey, patch), [
    {line: variantLine(variantId), match},
  ])
}
