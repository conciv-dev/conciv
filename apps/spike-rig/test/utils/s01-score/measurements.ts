import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {spawnSync} from 'node:child_process'
import {MeasurementsSchema, type Measurement} from '../../../src/s01/score/rebase.js'
import {REBASE_CHECK} from './paths.js'

const SITES = [
  ['v1', 'a.test', 'b.test'],
  ['v2', 'c.test', 'd.test'],
  ['v3', 'e.test', 'f.test'],
  ['v4', 'g.test', 'h.test'],
  ['v5', 'i.test', 'j.test'],
  ['v6', 'k.test', 'l.test'],
] as const

export const PAIRING = SITES.map(([variantId, first, second]) => ({
  variantId,
  sites: [first, second] as [string, string],
}))

export function measurement(pin: string, siteKey: string, fields: Partial<Measurement> = {}): Measurement {
  const variantId = PAIRING.find((entry) => entry.sites.includes(siteKey))?.variantId ?? 'v1'
  return {
    pin,
    variantId,
    siteKey,
    noiseFloor: 0,
    originalVsUnmodified: 0.3,
    emptyVsOriginal: 0.3,
    regeneratedVsOriginal: 0.001,
    ...fields,
  }
}

export function allSites(pin: string, fieldsFor: (siteKey: string) => Partial<Measurement>): Measurement[] {
  return PAIRING.flatMap((entry) => entry.sites.map((siteKey) => measurement(pin, siteKey, fieldsFor(siteKey))))
}

export function referenceVerdict(records: readonly Measurement[], pin: string): {code: number | null; line: string} {
  const dir = tempDir('s01-measurements-')
  const variants = join(dir, 'variants.json')
  const file = join(dir, 'measurements.json')
  mkdirSync(dir, {recursive: true})
  writeFileSync(variants, JSON.stringify({v: 1, variants: PAIRING}))
  writeFileSync(file, JSON.stringify(MeasurementsSchema.parse({v: 1, records})))
  const result = spawnSync(process.execPath, [REBASE_CHECK, '--variants', variants, file], {encoding: 'utf8'})
  const line = result.stdout.split('\n').find((candidate) => candidate.startsWith(`${pin} (d) `)) ?? ''
  return {code: result.status, line}
}
