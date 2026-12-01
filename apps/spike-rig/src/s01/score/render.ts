import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {chromium, type Browser, type BrowserContext, type Page} from 'playwright'
import {PNG} from 'pngjs'
import diff from '@blazediff/core'
import type {Overlay} from '@internal/overlay'
import {PIXEL_THRESHOLD, VIEWPORT_HEIGHT, VIEWPORT_WIDTH} from './limits.js'

export type Renderer = {
  render(snapshotUrl: string, overlay: Overlay | undefined): Promise<Uint8Array>
  probe(snapshotUrl: string): Promise<Uint8Array>
  close(): Promise<void>
}

export const EMPTY_OVERLAY: Overlay = {v: 1, ops: []}

const RENDER_PAGES = 6

function runtimeSource(): string {
  return readFileSync(createRequire(import.meta.url).resolve('@internal/overlay-runtime/global'), 'utf8')
}

function pagePool(context: BrowserContext, size: number): <T>(use: (page: Page) => Promise<T>) => Promise<T> {
  const idle: Page[] = []
  const waiting: ((page: Page | undefined) => void)[] = []
  let open = 0

  function free(): void {
    open -= 1
    waiting.shift()?.(undefined)
  }

  async function acquire(): Promise<Page> {
    const reused = idle.pop()
    if (reused !== undefined) return reused
    if (open < size) {
      open += 1
      try {
        return await context.newPage()
      } catch (error) {
        free()
        throw error
      }
    }
    const handed = await new Promise<Page | undefined>((resolve) => waiting.push(resolve))
    return handed ?? acquire()
  }

  function release(page: Page): void {
    const next = waiting.shift()
    if (next === undefined) idle.push(page)
    else next(page)
  }

  async function discard(page: Page): Promise<void> {
    free()
    await page.close().catch(() => undefined)
  }

  return async (use) => {
    const page = await acquire()
    try {
      const result = await use(page)
      release(page)
      return result
    } catch (error) {
      await discard(page)
      throw error
    }
  }
}

async function shoot(
  page: Page,
  runtime: string,
  snapshotUrl: string,
  overlay: Overlay | undefined,
): Promise<Uint8Array> {
  await page.goto(snapshotUrl, {waitUntil: 'load'})
  if (overlay !== undefined) {
    const apply = `void globalThis.__concivOverlay.applyOverlay(document, ${JSON.stringify(overlay)}, {mode: 'preview'})`
    await page.evaluate(`${runtime}\n;${apply}`)
  }
  await page.evaluate(() => document.fonts.ready)
  return await page.screenshot({type: 'png', animations: 'disabled', caret: 'initial'})
}

function renderKey(snapshotUrl: string, overlay: Overlay | undefined): string {
  return `${snapshotUrl}\n${overlay === undefined ? 'none' : JSON.stringify(overlay)}`
}

function freshContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({
    viewport: {width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT},
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    reducedMotion: 'reduce',
    offline: true,
  })
}

async function shootInOwnContext(browser: Browser, runtime: string, snapshotUrl: string): Promise<Uint8Array> {
  const context = await freshContext(browser)
  try {
    return await shoot(await context.newPage(), runtime, snapshotUrl, undefined)
  } finally {
    await context.close().catch(() => undefined)
  }
}

export async function openRenderer(): Promise<Renderer> {
  const browser = await chromium.launch()
  try {
    const runtime = runtimeSource()
    const context = await freshContext(browser)
    const withPage = pagePool(context, RENDER_PAGES)
    const capture = (snapshotUrl: string, overlay: Overlay | undefined): Promise<Uint8Array> =>
      withPage((page) => shoot(page, runtime, snapshotUrl, overlay))
    const rendered = new Map<string, Promise<Uint8Array>>()
    return {
      render(snapshotUrl, overlay) {
        const key = renderKey(snapshotUrl, overlay)
        const known = rendered.get(key)
        if (known !== undefined) return known
        const pending = capture(snapshotUrl, overlay)
        rendered.set(key, pending)
        return pending
      },
      probe: (snapshotUrl) => shootInOwnContext(browser, runtime, snapshotUrl),
      close: () => browser.close(),
    }
  } catch (error) {
    await browser.close()
    throw error
  }
}

export type PixelDiff = {differing: number; total: number; ratio: number}

export type Comparer = {compare(first: Uint8Array, second: Uint8Array): PixelDiff}

const PNG_SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
const IHDR_END = 24

function pngSize(bytes: Uint8Array): {width: number; height: number} | undefined {
  if (bytes.length < IHDR_END || Buffer.compare(bytes.subarray(0, PNG_SIGNATURE.length), PNG_SIGNATURE) !== 0) {
    return undefined
  }
  if (Buffer.from(bytes.subarray(12, 16)).toString('latin1') !== 'IHDR') return undefined
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return {width: view.getUint32(16), height: view.getUint32(20)}
}

export function comparePngs(first: Uint8Array, second: Uint8Array): PixelDiff {
  const size = pngSize(first)
  if (size !== undefined && Buffer.compare(first, second) === 0) {
    return {differing: 0, total: size.width * size.height, ratio: 0}
  }
  const a = PNG.sync.read(Buffer.from(first))
  const b = PNG.sync.read(Buffer.from(second))
  const differing = diff(a.data, b.data, undefined, a.width, a.height, {threshold: PIXEL_THRESHOLD})
  const total = a.width * a.height
  return {differing, total, ratio: differing / total}
}

function digest(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export function createComparer(): Comparer {
  const compared = new Map<string, PixelDiff>()
  return {
    compare(first, second) {
      const key = `${digest(first)}|${digest(second)}`
      const known = compared.get(key)
      if (known !== undefined) return known
      const result = comparePngs(first, second)
      compared.set(key, result)
      return result
    },
  }
}
