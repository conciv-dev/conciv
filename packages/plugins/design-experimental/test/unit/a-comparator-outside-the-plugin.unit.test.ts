import {PNG} from 'pngjs'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {type Box, compare, measureFloor, withBrowser} from '../../scripts/compare-renders.js'

describe('a comparator the plugin does not own', () => {
  const CHANNELS = 4
  const OPAQUE = 255
  const WIDTH = 40
  const HEIGHT = 30
  const TIMES = 3
  const RECTANGLE: Box = {x: 5, y: 5, w: 10, h: 5}
  const STATIC_PAGE =
    '<!doctype html><title>a static page</title><style>body{margin:0;background:#101010}' +
    'main{width:120px;height:80px;background:#f0f0f0;font:16px/1.2 serif}</style><main>a static page</main>'

  const painted = (rectangle: Box | null): Uint8Array => {
    const png = new PNG({width: WIDTH, height: HEIGHT})
    for (let y = 0; y < HEIGHT; y += 1)
      for (let x = 0; x < WIDTH; x += 1) {
        const within =
          rectangle !== null &&
          x >= rectangle.x &&
          x < rectangle.x + rectangle.w &&
          y >= rectangle.y &&
          y < rectangle.y + rectangle.h
        const at = (y * WIDTH + x) * CHANNELS
        png.data[at] = within ? OPAQUE : 0
        png.data[at + 1] = within ? OPAQUE : 0
        png.data[at + 2] = within ? OPAQUE : 0
        png.data[at + 3] = OPAQUE
      }
    return new Uint8Array(PNG.sync.write(png))
  }

  it('answers nothing differing for one picture against itself, and states the floor it measured', async () => {
    const same = painted(null)
    const itself = compare({first: same, second: same, glyphs: []})
    expect(itself.differing).toBe(0)
    expect(itself.region).toEqual({width: WIDTH, height: HEIGHT, pixels: WIDTH * HEIGHT})
    expect(itself.beyond).toEqual({
      first: {rows: 0, columns: 0, pixels: 0},
      second: {rows: 0, columns: 0, pixels: 0},
    })

    const page = join(tempDir('compare-renders-'), 'static.html')
    writeFileSync(page, STATIC_PAGE)
    const floor = await withBrowser((browser) =>
      measureFloor({
        browser,
        url: `file://${page}`,
        viewport: {width: 200, height: 160},
        scale: 1,
        boundary: {states: 'box', box: {x: 0, y: 0, w: 120, h: 80}},
        times: TIMES,
      }),
    )
    expect(floor.times).toBe(TIMES)
    expect(floor.counts).toHaveLength(TIMES - 1)
    expect(floor.counts.every((count) => Number.isInteger(count))).toBe(true)
    expect(floor.most).toBe(floor.counts.reduce((most, count) => Math.max(most, count), 0))
  })

  it('counts a known rectangle, and moves that count to the text side when it is stated as a glyph box', () => {
    const area = RECTANGLE.w * RECTANGLE.h
    const apart = compare({first: painted(null), second: painted(RECTANGLE), glyphs: []})
    expect(apart.differing).toBe(area)
    expect(apart.glyphs).toEqual({boxes: [], inside: 0, outside: area})

    const asGlyphs = compare({first: painted(null), second: painted(RECTANGLE), glyphs: [RECTANGLE]})
    expect(asGlyphs.differing).toBe(area)
    expect(asGlyphs.glyphs).toEqual({boxes: [RECTANGLE], inside: area, outside: 0})
  })
})
