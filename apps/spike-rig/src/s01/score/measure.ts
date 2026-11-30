import {existsSync, readFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {Overlay} from '@internal/overlay'
import {compileOverlaySource} from '@internal/overlay/compile'
import type {RebaseRecord} from '../turn-log.js'
import {comparePngs, EMPTY_OVERLAY, type Renderer} from './render.js'
import type {Measurement} from './rebase.js'
import type {Variant} from './variants.js'

export const SNAPSHOT_FILE = 'snapshot.mhtml'

export type MeasureOutcome = {
  record: RebaseRecord
  siteKey: string | undefined
  measurement: Measurement | undefined
  regenerated: 'regenerated' | 'empty-fallback' | undefined
  note: string
}

function resolveFile(runDir: string, record: RebaseRecord, relative: string): string | undefined {
  const candidates = [join(runDir, record.pin, record.variantId, relative), join(runDir, relative)]
  return candidates.find((path) => existsSync(path))
}

function loadOverlay(runDir: string, record: RebaseRecord, relative: string): Overlay | undefined {
  const path = resolveFile(runDir, record, relative)
  if (path === undefined) return undefined
  const compiled = compileOverlaySource(readFileSync(path, 'utf8'))
  return compiled.ok ? compiled.overlay : undefined
}

function findSiteKey(record: RebaseRecord, variant: Variant | undefined): string | undefined {
  const segments = record.capturePath.split('/')
  return variant?.sites.find((site) => segments.includes(site))
}

function skipped(record: RebaseRecord, siteKey: string | undefined, note: string): MeasureOutcome {
  return {record, siteKey, measurement: undefined, regenerated: undefined, note}
}

export async function measureRebase(
  renderer: Renderer,
  runDir: string,
  record: RebaseRecord,
  variants: readonly Variant[],
): Promise<MeasureOutcome> {
  const siteKey = findSiteKey(
    record,
    variants.find((variant) => variant.variantId === record.variantId),
  )
  if (siteKey === undefined)
    return skipped(record, siteKey, `${record.capturePath} names no Site of ${record.variantId}`)
  const snapshot = join(runDir, dirname(record.capturePath), SNAPSHOT_FILE)
  if (!existsSync(snapshot)) return skipped(record, siteKey, `${SNAPSHOT_FILE} is missing for ${siteKey}`)
  const original = loadOverlay(runDir, record, record.originalOverlayPath)
  if (original === undefined)
    return skipped(record, siteKey, `the original overlay of ${record.variantId} does not compile`)
  const loaded = record.ok ? loadOverlay(runDir, record, record.regeneratedOverlayPath) : undefined
  const url = pathToFileURL(snapshot).href
  const unmodified = await renderer.render(url, undefined)
  const again = await renderer.render(url, undefined)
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
      noiseFloor: comparePngs(unmodified, again).ratio,
      originalVsUnmodified: comparePngs(shown, unmodified).ratio,
      emptyVsOriginal: comparePngs(empty, shown).ratio,
      regeneratedVsOriginal: comparePngs(regenerated, shown).ratio,
    },
  }
}
