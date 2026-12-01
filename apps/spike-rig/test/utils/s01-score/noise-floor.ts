import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {measureRebase, SNAPSHOT_FILE} from '../../../src/s01/score/measure.js'
import type {ScoredRebase} from '../../../src/s01/score/records.js'
import {createComparer, type Renderer} from '../../../src/s01/score/render.js'
import {HIDE_CARD, overlaySource, PAGE_HTML, wrapMhtml} from './page.js'
import {pageWithBlackRows} from './png.js'

export const RANDOM_PAINT = pathToFileURL(
  fileURLToPath(new URL('../../fixtures/random-paint.html', import.meta.url)),
).href

const PIN = 'model-fixture'
const VARIANT = 'v1'
const SITE = 'a.test'

function writeStubRun(): {runDir: string; record: ScoredRebase} {
  const runDir = tempDir('s01-noise-floor-')
  const captureDir = join(runDir, 'captures', SITE)
  const variantDir = join(runDir, PIN, VARIANT)
  mkdirSync(captureDir, {recursive: true})
  mkdirSync(variantDir, {recursive: true})
  writeFileSync(join(captureDir, SNAPSHOT_FILE), wrapMhtml(PAGE_HTML))
  writeFileSync(join(variantDir, 'original.ts'), overlaySource(HIDE_CARD))
  writeFileSync(join(variantDir, 'regenerated.ts'), overlaySource(HIDE_CARD))
  const record: ScoredRebase = {
    v: 1,
    kind: 'rebase',
    runId: 'run-fixture',
    pin: PIN,
    variantId: VARIANT,
    sourceHead: 'head',
    capturePath: join('captures', SITE, 'capture.json'),
    originalOverlayPath: 'original.ts',
    regeneratedOverlayPath: 'regenerated.ts',
    ok: true,
    siteKey: SITE,
  }
  return {runDir, record}
}

function stubRenderer(probeRows: number): Renderer {
  const rendered = pageWithBlackRows(0)
  const probed = pageWithBlackRows(probeRows)
  return {
    render: () => Promise.resolve(rendered),
    probe: () => Promise.resolve(probed),
    close: () => Promise.resolve(),
  }
}

export async function readNoiseFloor(probeRows: number): Promise<number | undefined> {
  const {runDir, record} = writeStubRun()
  const outcome = await measureRebase(stubRenderer(probeRows), createComparer(), runDir, record, [
    {variantId: VARIANT, sites: [SITE, 'b.test']},
  ])
  return outcome.measurement?.noiseFloor
}
