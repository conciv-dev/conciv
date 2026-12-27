import {describe, expect, it} from 'vitest'
import {comparePixels} from '../../src/raster/compare.js'
import {createRaster, readPng, writePng} from '../../src/raster/raster.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {FILL, INK, OTHER_INK, WHITE, markedPixels, painted, softEdgedBox} from '../utils/raster-fixture.js'

describe('comparing what the page rendered with what the design renders', () => {
  const deltaE2000 = MEASURED_TOLERANCES.color.provisionalTextAndEdgeDeltaE2000

  const SIDE = 40

  const BOX = {x: 5, y: 5, w: 10, h: 10}

  it('reports no difference when both renderings carry the same pixels', () => {
    const page = painted({side: SIDE, ground: WHITE, box: BOX, ink: INK})
    const design = readPng(writePng(painted({side: SIDE, ground: WHITE, box: BOX, ink: INK})))
    expect(design).not.toBeNull()
    const difference = comparePixels({page, design: design ?? page, deltaE2000})
    expect(difference?.differing).toBe(0)
    expect(difference?.share).toBe(0)
    expect(markedPixels(difference?.mask ?? page)).toEqual([])
  })

  it('marks the region that differs and nothing outside it', () => {
    const page = painted({side: SIDE, ground: WHITE, box: BOX, ink: INK})
    const design = painted({side: SIDE, ground: WHITE, box: BOX, ink: OTHER_INK})
    const difference = comparePixels({page, design, deltaE2000})
    expect(difference?.differing).toBe(BOX.w * BOX.h)
    expect(difference?.compared).toBe(SIDE * SIDE)
    expect(difference?.share).toBeCloseTo((BOX.w * BOX.h) / (SIDE * SIDE))
    const marked = markedPixels(difference?.mask ?? page)
    expect(marked).toHaveLength(BOX.w * BOX.h)
    expect(marked.every(({x, y}) => x >= BOX.x && x < BOX.x + BOX.w && y >= BOX.y && y < BOX.y + BOX.h)).toBe(true)
  })

  const NARROW = 30

  const TALL = 50

  const NOTHING = 0

  it('compares the region the two sides share from the corner they share, says what fell outside it on each side, and refuses outright when they share no region', () => {
    const page = painted({side: SIDE, ground: WHITE, box: BOX, ink: INK})
    const design = createRaster(painted({side: TALL, ground: WHITE, box: BOX, ink: OTHER_INK})).crop({
      x: 0,
      y: 0,
      w: NARROW,
      h: TALL,
    })

    const difference = comparePixels({page, design, deltaE2000})

    expect(difference?.region, 'the shared region is the two boxes met at the corner they share').toEqual({
      x: 0,
      y: 0,
      w: NARROW,
      h: SIDE,
    })
    expect(difference?.compared).toBe(NARROW * SIDE)
    expect(difference?.outside).toEqual({
      page: SIDE * SIDE - NARROW * SIDE,
      design: NARROW * TALL - NARROW * SIDE,
    })
    expect(difference?.differing, 'the patch inside the shared region differs and the rest agrees').toBe(BOX.w * BOX.h)
    expect({width: difference?.mask.width, height: difference?.mask.height}).toEqual({width: NARROW, height: SIDE})

    const shareNothing = comparePixels({
      page,
      design: createRaster(design).crop({x: 0, y: 0, w: NARROW, h: NOTHING}),
      deltaE2000,
    })

    expect(shareNothing, 'a design the page shares no region with is refused, rather than agreeing over nothing').toBe(
      null,
    )
  })
})

describe('the colour a region is', () => {
  const SIDE = 24

  const INSET = 6

  it('reads the fill and not the anti-aliased edge around it', () => {
    const raster = createRaster(softEdgedBox({side: SIDE, inset: INSET}))
    expect(raster.background({x: 0, y: 0, w: SIDE, h: SIDE})).toEqual(FILL)
    const inner = raster.crop({x: INSET, y: INSET, w: SIDE - INSET * 2, h: SIDE - INSET * 2})
    expect(inner.background({x: 0, y: 0, w: inner.width, h: inner.height})).toEqual(WHITE)
  })
})
