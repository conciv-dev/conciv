import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {SAME_OVERLAYS} from './page.js'
import {rateBeforehand} from './rate.js'
import {makeRun, PIN_CHEAP, type RebasePlan, type RunFixture} from './run-fixture.js'

export const SLOW = {timeout: 180_000}
export const SITE_KEY = /"siteKey":"[^"]*",/
export const E_ROW = 'e_variants_with_at_most_1_contradiction'

export function makePassingRun(): RunFixture {
  const fixture = makeRun({rebase: () => SAME_OVERLAYS})
  rateBeforehand(fixture.runDir, fixture.sheetsDir, [PIN_CHEAP], ({kind}) => ({score: kind === 'c' ? 5 : 0, pairs: []}))
  return fixture
}

export function readFirstVariant(fixture: RunFixture): RunFixture['variants'][number] {
  const [first] = fixture.variants
  if (first === undefined) throw new Error('the fixture has no Variant')
  return first
}

export function rewriteRebases(fixture: RunFixture, edit: (row: string) => string): void {
  const path = join(fixture.runDir, PIN_CHEAP, 'v1.jsonl')
  const rows = readFileSync(path, 'utf8').split('\n')
  writeFileSync(path, rows.map((row) => (row.includes('"kind":"rebase"') ? edit(row) : row)).join('\n'))
}

export function planFirstVariant(_pin: string, variantId: string): RebasePlan {
  return variantId === 'v1' ? SAME_OVERLAYS : undefined
}
