import {z} from 'zod'
import {PNG} from 'pngjs'
import pixelmatch from 'pixelmatch'
import playwright from 'playwright'
import {readFileSync} from 'node:fs'
import {errorMessage} from '@conciv/errors'
import type {Browser, Page} from 'playwright'

const CHANNELS = 4

const DEFAULT_TIMES = 5

const DEFAULT_SCALE = 1

const BOX_PARTS = 4

const COMPARATOR = 'scripts/compare-renders.ts'

const DIFFER =
  'pixelmatch 8.0.0 called directly with threshold 0 and includeAA true, so no difference is dropped as small or as ' +
  'anti-aliasing, and nothing is left out of the count but the glyph boxes the caller states'

const USAGE =
  'node scripts/compare-renders.ts compare <first.png> <second.png> [--glyphs <boxes.json>]\n' +
  'node scripts/compare-renders.ts trial <first-url> <second-url> --width <css px> --height <css px>\n' +
  '  [--scale <n>] [--box x,y,w,h | --selector <css>] [--glyphs <boxes.json>] [--floor <n>]\n' +
  'Reports how far two rendered sources are apart, and nothing else: no threshold here decides that either passes.\n' +
  'The boundary is the caller\u2019s. --box crops both captures at the same rectangle of CSS pixels; --selector crops\n' +
  'each at the box its own page gives that element. Whichever was stated is echoed back with the box it cut, so two\n' +
  'runs of two different pages can be shown to have been cropped identically.\n' +
  'Glyph boxes are read, never invented: a JSON array of {"x","y","w","h"} in the pixels of the cropped picture. The\n' +
  'differences inside them and outside them are reported as two numbers whose sum is the whole count.\n' +
  '--floor <n> captures the first source n times over and reports the differing pixels between those captures, the\n' +
  `noise floor every other number here sits on. Default ${String(DEFAULT_TIMES)}; fewer than two captures measure no ` +
  'floor at all and report none rather than zero.'

export type Box = {readonly x: number; readonly y: number; readonly w: number; readonly h: number}

type Viewport = {readonly width: number; readonly height: number}

type Boundary = {readonly states: 'box'; readonly box: Box} | {readonly states: 'selector'; readonly selector: string}

export type Beyond = {readonly rows: number; readonly columns: number; readonly pixels: number}

export type Region = {readonly width: number; readonly height: number; readonly pixels: number}

export type Difference = {
  readonly region: Region
  readonly differing: number
  readonly glyphs: {readonly boxes: readonly Box[]; readonly inside: number; readonly outside: number}
  readonly beyond: {readonly first: Beyond; readonly second: Beyond}
}

export type Floor = {readonly times: number; readonly counts: readonly number[]; readonly most: number | null}

type Shot = {readonly bytes: Uint8Array; readonly clip: Box}

type Pixels = {readonly width: number; readonly height: number; readonly data: Uint8Array}

type Taking = {
  readonly browser: Browser
  readonly url: string
  readonly viewport: Viewport
  readonly scale: number
  readonly boundary: Boundary
}

const BoxSchema = z.object({x: z.number(), y: z.number(), w: z.number(), h: z.number()})

const GlyphBoxesSchema = z.array(BoxSchema)

const decode = (bytes: Uint8Array): Pixels => {
  const read = PNG.sync.read(Buffer.from(bytes))
  return {width: read.width, height: read.height, data: new Uint8Array(read.data)}
}

const cutTopLeft = (pixels: Pixels, width: number, height: number): Uint8Array => {
  if (pixels.width === width && pixels.height === height) return pixels.data
  const cut = new Uint8Array(width * height * CHANNELS)
  for (let row = 0; row < height; row += 1) {
    const from = row * pixels.width * CHANNELS
    cut.set(pixels.data.subarray(from, from + width * CHANNELS), row * width * CHANNELS)
  }
  return cut
}

const glyphMask = (input: {readonly width: number; readonly height: number; readonly boxes: readonly Box[]}) => {
  const mask = new Uint8Array(input.width * input.height)
  for (const box of input.boxes) {
    const fromX = Math.max(Math.round(box.x), 0)
    const fromY = Math.max(Math.round(box.y), 0)
    const toX = Math.min(Math.round(box.x + box.w), input.width)
    const toY = Math.min(Math.round(box.y + box.h), input.height)
    for (let y = fromY; y < toY; y += 1) for (let x = fromX; x < toX; x += 1) mask[y * input.width + x] = 1
  }
  return mask
}

const countBeyond = (pixels: Pixels, region: Region): Beyond => ({
  rows: pixels.height - region.height,
  columns: pixels.width - region.width,
  pixels: pixels.width * pixels.height - region.pixels,
})

export const compare = (input: {
  readonly first: Uint8Array
  readonly second: Uint8Array
  readonly glyphs: readonly Box[]
}): Difference => {
  const first = decode(input.first)
  const second = decode(input.second)
  const width = Math.min(first.width, second.width)
  const height = Math.min(first.height, second.height)
  const region = {width, height, pixels: width * height}
  const left = cutTopLeft(first, width, height)
  const right = cutTopLeft(second, width, height)
  const differing = pixelmatch(left, right, null, width, height, {threshold: 0, includeAA: true})
  const outside = pixelmatch(left, right, null, width, height, {
    threshold: 0,
    includeAA: true,
    ignoreMask: glyphMask({width, height, boxes: input.glyphs}),
  })
  return {
    region,
    differing,
    glyphs: {boxes: [...input.glyphs], inside: differing - outside, outside},
    beyond: {first: countBeyond(first, region), second: countBeyond(second, region)},
  }
}

const boxOnPage = async (page: Page, boundary: Boundary): Promise<Box> => {
  if (boundary.states === 'box') return boundary.box
  const found = await page.locator(boundary.selector).boundingBox()
  if (found === null) throw new Error(`the page states no element at ${boundary.selector}, so no boundary was cut`)
  return {x: found.x, y: found.y, w: found.width, h: found.height}
}

export const capture = async (input: Taking): Promise<Shot> => {
  const page = await input.browser.newPage({viewport: input.viewport, deviceScaleFactor: input.scale})
  try {
    await page.goto(input.url, {waitUntil: 'load'})
    const clip = await boxOnPage(page, input.boundary)
    const shot = await page.screenshot({clip: {x: clip.x, y: clip.y, width: clip.w, height: clip.h}})
    return {bytes: new Uint8Array(shot), clip}
  } finally {
    await page.close()
  }
}

export const measureFloor = async (input: Taking & {readonly times: number}): Promise<Floor> => {
  const taken: Uint8Array[] = []
  for (let time = 0; time < input.times; time += 1) taken.push((await capture(input)).bytes)
  const [first] = taken
  if (first === undefined) return {times: input.times, counts: [], most: null}
  const counts = taken.slice(1).map((bytes) => compare({first, second: bytes, glyphs: []}).differing)
  return {
    times: input.times,
    counts,
    most: counts.length === 0 ? null : counts.reduce((most, count) => Math.max(most, count), 0),
  }
}

export const withBrowser = async <T>(run: (browser: Browser) => Promise<T>): Promise<T> => {
  const {chromium} = playwright
  const browser = await chromium.launch()
  try {
    return await run(browser)
  } finally {
    await browser.close()
  }
}

type Source = {readonly png: string} | {readonly url: string; readonly clip: Box}

const reported = (input: {
  readonly sources: {readonly first: Source; readonly second: Source}
  readonly boundary: Boundary | null
  readonly viewport: Viewport | null
  readonly scale: number | null
  readonly from: string | null
  readonly difference: Difference
  readonly floor: Floor | null
}) => ({
  comparator: COMPARATOR,
  differ: DIFFER,
  sources: input.sources,
  boundary: input.boundary,
  viewport: input.viewport,
  scale: input.scale,
  glyphs: {
    from: input.from,
    boxes: input.difference.glyphs.boxes,
    inside: input.difference.glyphs.inside,
    outside: input.difference.glyphs.outside,
  },
  region: input.difference.region,
  differing: input.difference.differing,
  beyond: input.difference.beyond,
  floor: input.floor,
})

const readFlags = (argv: readonly string[]): ReadonlyMap<string, string> => {
  const given = new Map<string, string>()
  for (let at = 0; at < argv.length; at += 2) {
    const key = argv[at]
    const value = argv[at + 1]
    if (key === undefined || !key.startsWith('--') || value === undefined)
      throw new Error(`${USAGE}\n\nnot a --flag and its value: ${String(argv[at])}`)
    given.set(key.slice(2), value)
  }
  return given
}

const readNumber = (given: ReadonlyMap<string, string>, key: string, fallback: number | null): number => {
  const raw = given.get(key)
  if (raw === undefined) {
    if (fallback === null) throw new Error(`${USAGE}\n\n--${key} is required`)
    return fallback
  }
  const value = Number(raw)
  if (!Number.isFinite(value)) throw new Error(`--${key} is not a number: ${raw}`)
  return value
}

const readBoundary = (given: ReadonlyMap<string, string>): Boundary => {
  const stated = given.get('box')
  const selector = given.get('selector')
  if (stated !== undefined && selector !== undefined)
    throw new Error(`${USAGE}\n\n--box and --selector both state a boundary; state one of them`)
  if (selector !== undefined) return {states: 'selector', selector}
  if (stated === undefined) throw new Error(`${USAGE}\n\n--box or --selector states the boundary; it is never inferred`)
  const parts = stated.split(',').map(Number)
  const [x, y, w, h] = parts
  if (parts.length !== BOX_PARTS || x === undefined || y === undefined || w === undefined || h === undefined)
    throw new Error(`--box takes x,y,w,h in CSS pixels: ${stated}`)
  if (parts.some((part) => !Number.isFinite(part)))
    throw new Error(`--box holds something that is not a number: ${stated}`)
  return {states: 'box', box: {x, y, w, h}}
}

const readGlyphs = (
  given: ReadonlyMap<string, string>,
): {readonly from: string | null; readonly boxes: readonly Box[]} => {
  const from = given.get('glyphs')
  if (from === undefined) return {from: null, boxes: []}
  return {from, boxes: GlyphBoxesSchema.parse(JSON.parse(readFileSync(from, 'utf8')))}
}

const main = async (argv: readonly string[]): Promise<void> => {
  const [command, first, second, ...rest] = argv
  if (first === undefined || second === undefined) throw new Error(USAGE)
  const given = readFlags(rest)
  const glyphs = readGlyphs(given)
  if (command === 'compare') {
    const difference = compare({
      first: readFileSync(first),
      second: readFileSync(second),
      glyphs: glyphs.boxes,
    })
    const document = reported({
      sources: {first: {png: first}, second: {png: second}},
      boundary: null,
      viewport: null,
      scale: null,
      from: glyphs.from,
      difference,
      floor: null,
    })
    console.log(JSON.stringify(document, null, 2))
    return
  }
  if (command !== 'trial') throw new Error(USAGE)
  const viewport = {width: readNumber(given, 'width', null), height: readNumber(given, 'height', null)}
  const scale = readNumber(given, 'scale', DEFAULT_SCALE)
  const boundary = readBoundary(given)
  const times = readNumber(given, 'floor', DEFAULT_TIMES)
  const document = await withBrowser(async (browser) => {
    const before = await capture({browser, url: first, viewport, scale, boundary})
    const after = await capture({browser, url: second, viewport, scale, boundary})
    return reported({
      sources: {first: {url: first, clip: before.clip}, second: {url: second, clip: after.clip}},
      boundary,
      viewport,
      scale,
      from: glyphs.from,
      difference: compare({first: before.bytes, second: after.bytes, glyphs: glyphs.boxes}),
      floor: await measureFloor({browser, url: first, viewport, scale, boundary, times}),
    })
  })
  console.log(JSON.stringify(document, null, 2))
}

if (import.meta.main)
  await main(process.argv.slice(2)).catch((reason: unknown) => {
    console.error(errorMessage(reason))
    process.exit(1)
  })
