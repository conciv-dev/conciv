import {describe, expect, it} from 'vitest'
import type {Box} from '../../src/model/geometry.js'
import type {Pixels} from '../../src/raster/raster.js'
import {comparePixels} from '../../src/raster/compare.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {maskedBy, whatWasCompared} from '../../src/check/pixels.js'
import {FILL, flat, INK, painted, WHITE} from '../utils/raster-fixture.js'
import {
  type ArtworkRegions,
  type Look,
  readImageLevels,
  type SideFrame,
  type TextRegions,
} from '../../src/check/image-levels.js'

describe('the mask the pixel pass hands the levels', () => {
  const SIDE = 8

  const DIFFERS = 1

  const NONE = 0

  const SPOT = {x: 2, y: 3, w: 2, h: 2}

  const compare = maskedBy(MEASURED_TOLERANCES.color.provisionalTextAndEdgeDeltaE2000)

  const counted = (differs: Uint8Array): number => differs.reduce((total, pixel) => total + pixel, NONE)

  it('marks nothing when the page and the design carry the same pixels', () => {
    const mask = compare(flat({side: SIDE, colour: WHITE}), flat({side: SIDE, colour: WHITE}))
    expect({width: mask.width, height: mask.height}).toEqual({width: SIDE, height: SIDE})
    expect(counted(mask.differs)).toBe(NONE)
  })

  it('marks every pixel of a patch the design does not paint', () => {
    const mask = compare(painted({side: SIDE, ground: WHITE, box: SPOT, ink: INK}), flat({side: SIDE, colour: WHITE}))
    expect(counted(mask.differs)).toBe(SPOT.w * SPOT.h)
    expect(mask.differs[(SPOT.y * SIDE + SPOT.x) | NONE]).toBe(DIFFERS)
  })

  it('covers the square the two sides share when they are not the same size, and marks every pixel of it the design does not paint', () => {
    const mask = compare(flat({side: SIDE, colour: FILL}), flat({side: SIDE + DIFFERS, colour: WHITE}))
    expect({width: mask.width, height: mask.height}).toEqual({width: SIDE, height: SIDE})
    expect(counted(mask.differs)).toBe(SIDE * SIDE)
  })
})

describe('what the comparison says of itself', () => {
  const SIDE = 64

  const NONE = 0

  const STEP = 1

  const CHANNELS = 4

  const OPAQUE = 255

  const ACTUAL_SIZE = 1

  const ORIGIN = {x: 0, y: 0}

  const DELTA_E_2000 = MEASURED_TOLERANCES.color.provisionalTextAndEdgeDeltaE2000

  const OWNED: Box = {x: 4, y: 4, w: 6, h: 6}

  const GLYPHS: Box = {x: 20, y: 4, w: 6, h: 6}

  const BEYOND_EVERY_PAIR: Box = {x: 4, y: 40, w: 6, h: 6}

  const BELOW_THE_SHARED_REGION: Box = {x: 4, y: 66, w: 6, h: 4}

  const TALLER = 72

  const ROWS_BELOW = TALLER - SIDE

  const SEATED: Box = {x: 0, y: 0, w: 32, h: 32}

  const TYPED: Box = {x: 18, y: 2, w: 10, h: 10}

  const PATCH = OWNED.w * OWNED.h

  const inside = (box: Box, x: number, y: number): boolean =>
    x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h

  const paintedIn = (boxes: readonly Box[], height: number = SIDE): Pixels => {
    const data = new Uint8Array(SIDE * height * CHANNELS)
    for (let y = NONE; y < height; y += STEP)
      for (let x = NONE; x < SIDE; x += STEP) {
        const colour = boxes.some((box) => inside(box, x, y)) ? INK : WHITE
        data.set([colour[0], colour[1], colour[2], OPAQUE], (y * SIDE + x) * CHANNELS)
      }
    return {width: SIDE, height, data}
  }

  const seat: SideFrame = {
    target: {model: 'dom', key: 'seated'},
    design: {model: 'fom', key: '1:1'},
    box: SEATED,
    inPage: SEATED,
    inDesign: {
      states: 'box',
      box: SEATED,
      outside: {paints: 'inside', reason: 'the design states nothing at this node that paints outside its own box'},
    },
  }

  const NO_TEXT: TextRegions = {read: 'boxes', inPicture: [], reason: 'no node of this region draws text of its own'}

  const TYPE_LEFT_OUT: TextRegions = {
    read: 'boxes',
    inPicture: [TYPED],
    reason: 'the boxes the page stated for the glyphs of each node’s own text were left out of the comparison',
  }

  const NO_ARTWORK: ArtworkRegions = {
    read: 'candidates',
    candidates: [],
    reason: 'no node of the page region draws a box of its own from an asset',
  }

  const compared = (
    page: Pixels,
    text: TextRegions,
    artwork: ArtworkRegions = NO_ARTWORK,
    design: Pixels = flat({side: SIDE, colour: WHITE}),
  ) => {
    const look: Look = {
      level: 'shot',
      at: {model: 'fom', key: '1:0'},
      origin: ORIGIN,
      frames: [seat],
      text,
      artwork,
      taken: {
        took: 'rendered',
        page: {bitmap: page, scale: ACTUAL_SIZE},
        design: {bitmap: design, scale: ACTUAL_SIZE},
      },
    }
    const looking = readImageLevels({
      looks: [look],
      compare: maskedBy(DELTA_E_2000),
      tolerances: MEASURED_TOLERANCES,
    })
    return {
      looking,
      said: whatWasCompared({
        difference: comparePixels({page, design, deltaE2000: DELTA_E_2000}),
        looking,
        scale: ACTUAL_SIZE,
      }),
    }
  }

  const accountedFor = (looking: {readings: readonly {readonly differing: number}[]}): number =>
    looking.readings.reduce((total, reading) => total + reading.differing, NONE)

  it('counts the differing pixels it weighed and never the glyph pixels it left out of itself, and says how many of them no pair owns', () => {
    const {looking, said} = compared(paintedIn([OWNED, GLYPHS, BEYOND_EVERY_PAIR]), TYPE_LEFT_OUT)

    expect(
      said?.differing,
      'the glyph pixels are left out of the comparison on both sides, so the count of what it weighed leaves them out too',
    ).toBe(PATCH + PATCH)
    expect(said?.text, 'the differing glyph pixels are counted where they are named, and there alone').toMatchObject({
      left: 'out',
      pixels: TYPED.w * TYPED.h,
      differing: PATCH,
    })
    expect(said?.unattributed, 'the patch outside the box of every pair is the part no pair accounts for').toBe(PATCH)
    expect(
      (said?.differing ?? NONE) - (said?.unattributed ?? NONE),
      'what is left once the unattributed is taken off is what the pairs account for, pixel for pixel',
    ).toBe(accountedFor(looking))
  })

  it('leaves a pair the glyphs do not reach exactly as it was, counting every differing pixel of the region it covered', () => {
    const page = paintedIn([OWNED, BEYOND_EVERY_PAIR])
    const {looking, said} = compared(page, NO_TEXT)

    expect(said?.differing, 'a comparison that left nothing out counts every pixel the two pictures differ in').toBe(
      comparePixels({page, design: flat({side: SIDE, colour: WHITE}), deltaE2000: DELTA_E_2000})?.differing,
    )
    expect(said?.text).toMatchObject({left: 'out', pixels: NONE, differing: NONE})
    expect(said?.unattributed).toBe(PATCH)
    expect(accountedFor(looking), 'the pair keeps the pixels of its own box').toBe(PATCH)
  })

  it('counts the rows nobody weighed apart from the pixels it weighed, so the two remainders of one answer never stand for each other', () => {
    const page = paintedIn([OWNED, GLYPHS, BEYOND_EVERY_PAIR, BELOW_THE_SHARED_REGION], TALLER)
    const {said} = compared(page, TYPE_LEFT_OUT)

    expect(said?.region, 'the two pictures are overlapped at the corner they share').toEqual({
      x: NONE,
      y: NONE,
      w: SIDE,
      h: SIDE,
    })
    expect(said?.outside, 'the rows of the page below that region are counted as rows nobody weighed').toMatchObject({
      left: 'out',
      page: {pixels: SIDE * ROWS_BELOW, rows: ROWS_BELOW, columns: NONE},
      design: {pixels: NONE, rows: NONE, columns: NONE},
    })
    expect(
      said?.differing,
      'ink painted in the rows below the shared region is weighed by nothing, so it is in none of the counts of what was weighed',
    ).toBe(PATCH + PATCH)
    expect(said?.unattributed).toBe(PATCH)
    expect(said?.text).toMatchObject({left: 'out', differing: PATCH})
  })

  it('leaves the interior of artwork out of itself where the two sides differ only along the contours the design states, and weighs every pixel of it where they differ anywhere else', () => {
    const ART: Box = {x: 40, y: 40, w: 16, h: 16}
    const A_COLUMN_SHORT: Box = {x: ART.x, y: ART.y, w: ART.w - STEP, h: ART.h}
    const ANOTHER_PICTURE: Box = {x: 44, y: 44, w: 8, h: 8}
    const design = paintedIn([ART])
    const drawingArtwork = (): ArtworkRegions => ({
      read: 'candidates',
      candidates: [
        {
          target: {model: 'dom', key: 'seated'},
          design: {model: 'fom', key: '1:1'},
          inPage: ART,
          inDesign: ART,
          interior: ART,
          drawn: {kind: 'svg', source: '', natural: {w: ART.w, h: ART.h}},
          stated: {kind: 'vector', source: null, fit: null},
          boxes: 'one',
        },
      ],
      reason: 'the interior of each box the page draws from an asset of its own was left out of the comparison',
    })
    const alongTheContour = compared(paintedIn([A_COLUMN_SHORT]), NO_TEXT, drawingArtwork(), design)

    expect(
      alongTheContour.said?.artwork,
      'the pixels of the interior are counted where they are named, and the differing ones among them with them',
    ).toMatchObject({left: 'out', pixels: ART.w * ART.h, differing: ART.h})
    expect(
      alongTheContour.said?.artwork.left === 'out' ? alongTheContour.said.artwork.seen : [],
      'the channel names what the page drew, what the design states, the two boxes and what it read of the two crops',
    ).toMatchObject([
      {
        design: {model: 'fom', key: '1:1'},
        target: {model: 'dom', key: 'seated'},
        box: {page: ART, design: ART},
        agrees: {read: 'contours', differing: ART.h, apartFromTheContours: NONE},
        left: 'out',
      },
    ])
    expect(
      alongTheContour.said?.differing,
      'a difference confined to the contours of artwork the design states is left out of the figure a builder reads for closeness',
    ).toBe(NONE)

    const elsewhere = compared(paintedIn([ANOTHER_PICTURE]), NO_TEXT, drawingArtwork(), design)
    const differingInTheInterior = ART.w * ART.h - ANOTHER_PICTURE.w * ANOTHER_PICTURE.h

    expect(
      elsewhere.said?.artwork,
      'a page that draws another picture inside one box has nothing left out of the comparison there',
    ).toMatchObject({left: 'out', pixels: NONE, differing: NONE})
    expect(
      elsewhere.said?.artwork.left === 'out' ? elsewhere.said.artwork.seen : [],
      'the channel says it read the two crops against the contours the design states and found them apart away from them',
    ).toMatchObject([{agrees: {read: 'contours', differing: differingInTheInterior}, left: 'in'}])
    expect(
      elsewhere.said?.differing,
      'every pixel of artwork the two sides disagree over away from its contours is weighed exactly as it was before this channel existed',
    ).toBe(differingInTheInterior)
  })
})
