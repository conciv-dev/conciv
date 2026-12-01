import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {chromium} from 'playwright'
import {PNG} from 'pngjs'
import diff from '@blazediff/core'
import type {Overlay} from '@internal/overlay'
import {PIXEL_THRESHOLD, VIEWPORT_HEIGHT, VIEWPORT_WIDTH} from './limits.js'

export type Renderer = {
  render(snapshotUrl: string, overlay: Overlay | undefined): Promise<Uint8Array>
  close(): Promise<void>
}

export const EMPTY_OVERLAY: Overlay = {v: 1, ops: []}

function runtimeSource(): string {
  return readFileSync(createRequire(import.meta.url).resolve('@internal/overlay-runtime/global'), 'utf8')
}

export async function openRenderer(): Promise<Renderer> {
  const browser = await chromium.launch()
  const runtime = runtimeSource()
  return {
    async render(snapshotUrl, overlay) {
      const context = await browser.newContext({
        viewport: {width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT},
        deviceScaleFactor: 1,
        locale: 'en-US',
        timezoneId: 'UTC',
        colorScheme: 'light',
        reducedMotion: 'reduce',
        offline: true,
      })
      try {
        const page = await context.newPage()
        await page.goto(snapshotUrl, {waitUntil: 'load'})
        if (overlay !== undefined) {
          const apply = `void globalThis.__concivOverlay.applyOverlay(document, ${JSON.stringify(overlay)}, {mode: 'preview'})`
          await page.evaluate(`${runtime}\n;${apply}`)
        }
        await page.evaluate(() => document.fonts.ready)
        return await page.screenshot({type: 'png', animations: 'disabled', caret: 'initial'})
      } finally {
        await context.close()
      }
    },
    close: () => browser.close(),
  }
}

export type PixelDiff = {differing: number; total: number; ratio: number}

export function comparePngs(first: Uint8Array, second: Uint8Array): PixelDiff {
  const a = PNG.sync.read(Buffer.from(first))
  const b = PNG.sync.read(Buffer.from(second))
  const differing = diff(a.data, b.data, undefined, a.width, a.height, {threshold: PIXEL_THRESHOLD})
  const total = a.width * a.height
  return {differing, total, ratio: differing / total}
}
