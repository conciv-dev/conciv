import {existsSync, readFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {Overlay} from '@internal/overlay'
import {compileOverlaySource} from '@internal/overlay/compile'
import {EMPTY_OVERLAY, type Comparer, type Renderer} from './render.js'
import type {ScoredRebase} from './records.js'
import type {Measurement} from './rebase.js'
import type {Variant} from './variants.js'

export const SNAPSHOT_FILE = 'snapshot.mhtml'

export type MeasureOutcome = {
  record: ScoredRebase
  siteKey: string
  measurement: Measurement | undefined
  regenerated: 'regenerated' | 'empty-fallback' | undefined
  note: string
}

function loadOverlay(runDir: string, record: ScoredRebase, relative: string): Overlay | undefined {
  const path = join(runDir, record.pin, record.variantId, relative)
  if (!existsSync(path)) return undefined
  const compiled = compileOverlaySource(readFileSync(path, 'utf8'))
  return compiled.ok ? compiled.overlay : undefined
}

function skipped(record: ScoredRebase, siteKey: string, note: string): MeasureOutcome {
  return {record, siteKey, measurement: undefined, regenerated: undefined, note}
}

export async function measureRebase(
  renderer: Renderer,
  comparer: Comparer,
  runDir: string,
  record: ScoredRebase,
  variants: readonly Variant[],
): Promise<MeasureOutcome> {
  const siteKey = record.siteKey
  const variant = variants.find((entry) => entry.variantId === record.variantId)
  if (variant?.sites.includes(siteKey) !== true)
    return skipped(record, siteKey, `${siteKey} is no Site of ${record.variantId}`)
  const snapshot = join(runDir, dirname(record.capturePath), SNAPSHOT_FILE)
  if (!existsSync(snapshot)) return skipped(record, siteKey, `${SNAPSHOT_FILE} is missing for ${siteKey}`)
  const original = loadOverlay(runDir, record, record.originalOverlayPath)
  if (original === undefined)
    return skipped(record, siteKey, `the original overlay of ${record.variantId} does not compile`)
  const loaded = record.ok ? loadOverlay(runDir, record, record.regeneratedOverlayPath) : undefined
  const url = pathToFileURL(snapshot).href
  const unmodified = await renderer.render(url, undefined)
  const again = await renderer.probe(url)
  const shown = await renderer.render(url, original)
  const empty = await renderer.render(url, EMPTY_OVERLAY)
  const regenerated = await renderer.render(url, loaded ?? EMPTY_OVERLAY)
  return {
    record,
    siteKey,
    regenerated: loaded === undefined ? 'empty-fallback' : 'regenerated',
    note: '',
    measurement: {
      pin: record.pin,
      variantId: record.variantId,
      siteKey,
      noiseFloor: comparer.compare(unmodified, again).ratio,
      originalVsUnmodified: comparer.compare(shown, unmodified).ratio,
      emptyVsOriginal: comparer.compare(empty, shown).ratio,
      regeneratedVsOriginal: comparer.compare(regenerated, shown).ratio,
    },
  }
}
