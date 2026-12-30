import {describe, expect, it} from 'vitest'
import {comparePixels} from '../../src/raster/compare.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {createRaster, readPng, writePng} from '../../src/raster/raster.js'
import {FILL, INK, markedPixels, OTHER_INK, painted, softEdgedBox, WHITE} from '../utils/raster-fixture.js'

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
    expect(
      difference?.outside,
      'two pictures of one size leave nothing outside the comparison, so the answer carries no accounting for it',
    ).toEqual({left: 'nothing'})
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
      left: 'out',
      page: {pixels: SIDE * SIDE - NARROW * SIDE, rows: NOTHING, columns: SIDE - NARROW},
      design: {pixels: NARROW * TALL - NARROW * SIDE, rows: TALL - SIDE, columns: NOTHING},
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

  it('counts the rows a taller design left outside the comparison, which the differing count alone never mentions', () => {
    const page = painted({side: SIDE, ground: WHITE, box: BOX, ink: INK})
    const design = createRaster(painted({side: TALL, ground: WHITE, box: BOX, ink: OTHER_INK})).crop({
      x: 0,
      y: 0,
      w: SIDE,
      h: TALL,
    })

    const difference = comparePixels({page, design, deltaE2000})

    expect(difference?.differing, 'the differing count is of the overlap and says nothing of the rows below it').toBe(
      BOX.w * BOX.h,
    )
    expect(difference?.compared).toBe(SIDE * SIDE)
    expect(
      difference?.outside,
      'the rows the design carries below the shared region are named, and on which side',
    ).toEqual({
      left: 'out',
      page: {pixels: NOTHING, rows: NOTHING, columns: NOTHING},
      design: {pixels: SIDE * (TALL - SIDE), rows: TALL - SIDE, columns: NOTHING},
    })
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
