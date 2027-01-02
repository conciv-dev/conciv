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

  it('leaves the pixels of an artwork interior that sit on a contour the design states out of the comparison, and weighs every pixel of it the two sides differ in anywhere else', () => {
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
      reason:
        'of the interior of each box the page draws from an asset of its own the comparison left out the pixels that sit on a contour',
    })
    const readBand = (said: ReturnType<typeof whatWasCompared>) => {
      const artwork = said?.artwork
      const agrees = artwork?.left === 'out' ? artwork.seen[0]?.agrees : undefined
      if (agrees === undefined || agrees.read !== 'contours')
        throw new Error('the channel read no interior against the contours')
      return agrees
    }

    const alongTheContour = compared(paintedIn([A_COLUMN_SHORT]), NO_TEXT, drawingArtwork(), design)
    const band = readBand(alongTheContour.said)

    expect(
      band.onTheContours + band.weighed,
      'the interior is accounted for pixel by pixel between the band that left the comparison and the flat area that stayed in it',
    ).toBe(ART.w * ART.h)
    expect(
      {differing: band.differing, apart: band.apartFromTheContours},
      'a difference confined to the ink of one picture is counted in the band and nothing of it is left weighed',
    ).toEqual({differing: ART.h, apart: NONE})
    expect(
      alongTheContour.said?.artwork,
      'the channel counts the pixels it left out and the differing ones among them, as the text channel does',
    ).toMatchObject({left: 'out', pixels: band.onTheContours, differing: ART.h})
    expect(
      alongTheContour.said?.differing,
      'the figure a builder reads for closeness is left without the contour difference two rasterisers of one picture make',
    ).toBe(NONE)

    const elsewhere = compared(paintedIn([ANOTHER_PICTURE]), NO_TEXT, drawingArtwork(), design)
    const apart = readBand(elsewhere.said)
    const differingInTheInterior = ART.w * ART.h - ANOTHER_PICTURE.w * ANOTHER_PICTURE.h

    expect(
      apart.differing + apart.apartFromTheContours,
      'every pixel the two sides differ in inside the interior is counted once, in the band or away from it',
    ).toBe(differingInTheInterior)
    expect(
      apart.apartFromTheContours,
      'a page that draws another picture inside one box differs in the flat interior, which is what the channel never leaves out',
    ).toBeGreaterThan(NONE)
    expect(
      elsewhere.said?.differing,
      'what the comparison still weighs of a page that draws another picture is exactly the difference away from the contours, so the defect survives the channel',
    ).toBe(apart.apartFromTheContours)

    const typeOverTheArtwork: TextRegions = {
      read: 'boxes',
      inPicture: [ART],
      reason: 'the boxes the page stated for the glyphs of each node’s own text were left out of the comparison',
    }
    const underType = compared(paintedIn([A_COLUMN_SHORT]), typeOverTheArtwork, drawingArtwork(), design)
    const ceded = readBand(underType.said)

    expect(
      {
        asText: ceded.leftOutAsText,
        onTheContours: ceded.onTheContours,
        weighed: ceded.weighed,
        differing: ceded.differing,
      },
      'a pixel of the interior the type channel has already left out is ceded to it and counted by neither side of this one',
    ).toEqual({asText: ART.w * ART.h, onTheContours: NONE, weighed: NONE, differing: NONE})
    expect(
      (underType.said?.differing ?? NONE) +
        (underType.said?.text.left === 'out' ? underType.said.text.differing : NONE) +
        (underType.said?.artwork.left === 'out' ? underType.said.artwork.differing : NONE),
      'the two channels partition what they leave out, so the three counts of an answer count every differing pixel of the region once between them',
    ).toBe(ART.h)
  })
})
