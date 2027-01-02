import {describe, expect, it} from 'vitest'
import type {Edge} from '../../src/model/edge.js'
import type {Tree} from '../../src/model/tree.js'
import type {Box} from '../../src/model/geometry.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {grownToHold, paintedOutside} from '../../src/check/outside.js'
import type {Bitmap, Compare, Render} from '../../src/check/renders.js'
import type {DomNode, FomEffect, FomNode, FomShadow, Mark} from '../../src/model/nodes.js'
import {
  A_CROP_IS_UNMARKED,
  type ArtworkRegions,
  type Look,
  readArtworkRegions,
  readAssetCandidates,
  readImageLevels,
  readPairedFrames,
  readRegistration,
  readSideFrames,
  readTextRegions,
  sayWhatNoCropWasCutFor,
  type SideFrame,
  type TextRegions,
} from '../../src/check/image-levels.js'

describe('three levels of looking attribute a difference to the node whose box owns it', () => {
  const CHANNELS = 4
  const SIDE = 100
  const OPAQUE = 255
  const PALE = 200
  const STEP = 1
  const NONE = 0
  const ACTUAL_SIZE = 1
  const ORIGIN = {x: 0, y: 0}

  const LEFT: Box = {x: 10, y: 10, w: 30, h: 30}
  const RIGHT: Box = {x: 40, y: 10, w: 30, h: 30}
  const OUTSIDE: Box = {x: 0, y: 70, w: 20, h: 20}
  const SPANNING: Box = {x: 30, y: 15, w: 20, h: 10}

  const inside = (box: Box) => (x: number, y: number) =>
    x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h

  const paint = (side: number, differs: (x: number, y: number) => boolean): Bitmap => {
    const data = new Uint8Array(side * side * CHANNELS)
    for (let y = NONE; y < side; y += STEP) {
      for (let x = NONE; x < side; x += STEP) {
        const at = (y * side + x) * CHANNELS
        data.fill(differs(x, y) ? PALE : OPAQUE, at, at + CHANNELS)
      }
    }
    return {width: side, height: side, data}
  }

  const flat = (side: number): Bitmap => paint(side, () => false)

  const comparePixels: Compare = (page, design) => {
    const differs = new Uint8Array(page.width * page.height)
    for (let index = NONE; index < differs.length; index += STEP) {
      const at = index * CHANNELS
      const apart = [...page.data.subarray(at, at + CHANNELS)].some(
        (value, channel) => value !== design.data[at + channel],
      )
      differs[index] = apart ? STEP : NONE
    }
    return {width: page.width, height: page.height, differs}
  }

  const element = (key: string, box: Box): DomNode => ({
    key,
    fingerprint: null,
    tag: 'div',
    box,
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  })

  const dom: Tree<DomNode> = {
    root: element('page', {x: 0, y: 0, w: SIDE, h: SIDE}),
    byKey: {
      page: element('page', {x: 0, y: 0, w: SIDE, h: SIDE}),
      left: element('left', LEFT),
      right: element('right', RIGHT),
    },
  }

  const pair = (design: string, target: string, level?: number): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: design},
    right: {model: 'dom', key: target},
    relation: 'equivalent',
    reason: {by: 'name', term: target},
    confidence: 1,
    margin: 1,
    moved: null,
    ...(level === undefined ? {} : {cover: {id: `fom:${design}`, level}}),
  })

  const pairs: readonly Edge[] = [pair('1:1', 'left'), pair('1:2', 'right')]

  const DESIGN_ORIGIN = {x: 200, y: 300}

  const paired = readPairedFrames({pairs, dom})

  const designTree = (): Tree<FomNode> => {
    const held = (key: string, box: Box): FomNode =>
      designFrame(key, {x: DESIGN_ORIGIN.x + box.x, y: DESIGN_ORIGIN.y + box.y, w: box.w, h: box.h})
    const children = [held('1:1', LEFT), held('1:2', RIGHT)]
    const region = {...designFrame('1:0', {...DESIGN_ORIGIN, w: SIDE, h: SIDE}), children}
    return {root: region, byKey: {'1:0': region, '1:1': children[0] as FomNode, '1:2': children[1] as FomNode}}
  }

  const sideFrames = (fom: Tree<FomNode> = designTree()) =>
    readSideFrames({
      paired,
      origin: ORIGIN,
      pageScale: ACTUAL_SIZE,
      fom,
      region: '1:0',
      designScale: ACTUAL_SIZE,
    })

  const frames = (): readonly SideFrame[] => sideFrames().frames

  const NO_TEXT: TextRegions = {read: 'boxes', inPicture: [], reason: 'the design states no text in this region'}

  const TEXT_UNREAD: TextRegions = {read: 'unread', reason: 'the design side of this region was not read here'}

  const NO_ARTWORK: ArtworkRegions = {
    read: 'candidates',
    candidates: [],
    reason: 'no node of the page region draws a box of its own from an asset',
  }

  const rendered = (
    page: Render,
    design: Render,
    text: TextRegions = NO_TEXT,
    artwork: ArtworkRegions = NO_ARTWORK,
  ): Look => ({
    level: 'shot',
    at: {model: 'fom', key: '1:0'},
    origin: ORIGIN,
    frames: frames(),
    text,
    artwork,
    taken: {took: 'rendered', page, design},
  })

  const sameScale = (differs: (x: number, y: number) => boolean, text: TextRegions = NO_TEXT): Look =>
    rendered({bitmap: paint(SIDE, differs), scale: ACTUAL_SIZE}, {bitmap: flat(SIDE), scale: ACTUAL_SIZE}, text)

  const drawing = (boxes: readonly Box[]): TextRegions => ({
    read: 'boxes',
    inPicture: boxes,
    reason: 'the box of every node that draws its own text',
  })

  const designFrame = (key: string, box: Box): FomNode => ({
    key,
    fingerprint: null,
    name: key,
    kind: 'frame',
    box,
    clips: null,
    radius: null,
    text: null,
    fills: [],
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: null,
    reflow: null,
    sizing: null,
    constraints: null,
    variables: {},
    ink: null,
    variants: {},
    children: [],
  })

  const look = (one: Look) => readImageLevels({looks: [one], compare: comparePixels, tolerances: MEASURED_TOLERANCES})

  it('attributes a difference to the node whose box owns it, names one outside every pair as unattributed, reports one spanning two pairs against both, reports nothing where the two renderings differ only in anti-aliasing, and says the level was unread where the two sides were taken at scales that do not agree', () => {
    const owned = look(sameScale(inside({x: 15, y: 15, w: 20, h: 20})))

    expect(owned.unread).toEqual([])
    expect(owned.differences.map((difference) => ({target: difference.target, box: difference.box}))).toEqual([
      {target: {model: 'dom', key: 'left'}, box: LEFT},
    ])

    const unowned = look(sameScale(inside(OUTSIDE)))

    expect(unowned.unread).toEqual([])
    expect(
      unowned.differences.map((difference) => ({target: difference.target, box: difference.box})),
      'a difference outside every paired node is unattributed, and carries its box',
    ).toEqual([{target: null, box: OUTSIDE}])

    const spanning = look(sameScale(inside(SPANNING)))

    expect(spanning.unread).toEqual([])
    expect(
      spanning.differences.map((difference) => difference.target),
      'a difference spanning two paired nodes is reported against both',
    ).toEqual([
      {model: 'dom', key: 'left'},
      {model: 'dom', key: 'right'},
    ])

    const SCATTER = 37
    const ACROSS = 7
    const DOWN = 13
    const scattered = look(sameScale((x, y) => (x * ACROSS + y * DOWN) % SCATTER === NONE))

    expect(scattered.differences, 'two renderings that differ only in anti-aliasing differ nowhere').toEqual([])
    expect(scattered.unread).toEqual([])

    const DOUBLE = 2
    const apart = look(rendered({bitmap: flat(SIDE * DOUBLE), scale: DOUBLE}, {bitmap: flat(SIDE), scale: ACTUAL_SIZE}))

    expect(apart.differences, 'two sides taken at scales that do not agree are not a comparison').toEqual([])
    expect(apart.unread).toEqual([
      {level: 'shot', at: {model: 'fom', key: '1:0'}, reason: 'the page is at 2x and the design at 1x'},
    ])
  })

  it('cuts a pair on each side where that side states the node, so a design node that sits elsewhere in its own frame is read where it sits, and names the pairs no crop could be cut for rather than dropping them', () => {
    const ASIDE = {x: 7, y: 9}
    const elsewhere = (): Tree<FomNode> => {
      const moved = designFrame('1:1', {
        x: DESIGN_ORIGIN.x + LEFT.x + ASIDE.x,
        y: DESIGN_ORIGIN.y + LEFT.y + ASIDE.y,
        w: LEFT.w,
        h: LEFT.h,
      })
      const other = designFrame('1:2', {
        x: DESIGN_ORIGIN.x + RIGHT.x,
        y: DESIGN_ORIGIN.y + RIGHT.y,
        w: RIGHT.w,
        h: RIGHT.h,
      })
      const region = {...designFrame('1:0', {...DESIGN_ORIGIN, w: SIDE, h: SIDE}), children: [moved, other]}
      return {root: region, byKey: {'1:0': region, '1:1': moved, '1:2': other}}
    }
    const looked = readImageLevels({
      looks: [{...sameScale(inside(LEFT)), frames: sideFrames(elsewhere()).frames}],
      compare: comparePixels,
      tolerances: MEASURED_TOLERANCES,
    })
    const reading = looked.readings.find((one) => one.target.key === 'left')

    expect(reading?.cut.sides, 'both sides state a box, so both are cut').toBe('both')
    expect(reading?.cut.inPage, 'the page side is cut where the page measured the node').toEqual(LEFT)
    expect(
      reading?.cut.sides === 'both' ? reading.cut.inDesign : null,
      'the design side is cut where the design states the node, which is the same window moved to its own origin',
    ).toEqual({x: LEFT.x + ASIDE.x, y: LEFT.y + ASIDE.y, w: LEFT.w, h: LEFT.h})

    const halfStated = (): Tree<FomNode> => {
      const one = designFrame('1:1', {
        x: DESIGN_ORIGIN.x + LEFT.x,
        y: DESIGN_ORIGIN.y + LEFT.y,
        w: LEFT.w,
        h: LEFT.h,
      })
      const region = {...designFrame('1:0', {...DESIGN_ORIGIN, w: SIDE, h: SIDE}), children: [one]}
      return {root: region, byKey: {'1:0': region, '1:1': one}}
    }
    const halved = readSideFrames({
      paired: readPairedFrames({pairs: [...pairs, pair('1:9', 'nowhere')], dom}),
      origin: ORIGIN,
      pageScale: ACTUAL_SIZE,
      fom: halfStated(),
      region: '1:0',
      designScale: ACTUAL_SIZE,
    })

    expect(
      halved.frames.map((one) => [one.target.key, one.inDesign.states]),
      'the pair the page measured a box for keeps its reading either way, and says whether the design states one',
    ).toEqual([
      ['left', 'box'],
      ['right', 'nothing'],
    ])
    expect(sayWhatNoCropWasCutFor(halved), 'each side says its own miss, counted once with an example').toEqual([
      expect.stringContaining('the page measured no box for 1'),
      expect.stringContaining('1 of the pairs this region was read through kept no crop'),
    ])

    const HALF_A_PIXEL = 0.5
    const ONE_MORE = 1
    const FRACTIONAL: Box = {x: LEFT.x + HALF_A_PIXEL, y: LEFT.y, w: LEFT.w, h: LEFT.h}
    const statedAtHalfAPixel = (): Tree<FomNode> => {
      const one = designFrame('1:1', {
        x: DESIGN_ORIGIN.x + FRACTIONAL.x,
        y: DESIGN_ORIGIN.y + FRACTIONAL.y,
        w: FRACTIONAL.w,
        h: FRACTIONAL.h,
      })
      const region = {...designFrame('1:0', {...DESIGN_ORIGIN, w: SIDE, h: SIDE}), children: [one]}
      return {root: region, byKey: {'1:0': region, '1:1': one}}
    }
    const fractional = readSideFrames({
      paired: readPairedFrames({
        pairs: [pair('1:1', 'left')],
        dom: {root: dom.root, byKey: {page: dom.root, left: element('left', FRACTIONAL)}},
      }),
      origin: ORIGIN,
      pageScale: ACTUAL_SIZE,
      fom: statedAtHalfAPixel(),
      region: '1:0',
      designScale: ACTUAL_SIZE,
    })
    const atHalfAPixel = readImageLevels({
      looks: [{...sameScale(inside(LEFT)), frames: fractional.frames}],
      compare: comparePixels,
      tolerances: MEASURED_TOLERANCES,
    }).readings.find((one) => one.target.key === 'left')
    const cutAtHalfAPixel = {x: LEFT.x, y: LEFT.y, w: LEFT.w + ONE_MORE, h: LEFT.h}

    expect(
      atHalfAPixel?.cut.inPage,
      'a box at half a pixel is cut outward, so the crop holds every pixel the box reaches',
    ).toEqual(cutAtHalfAPixel)
    expect(
      atHalfAPixel?.cut.sides === 'both' ? atHalfAPixel.cut.inDesign : null,
      'the design side is cut by the same rule, so the two crops are the same size and name one region',
    ).toEqual(cutAtHalfAPixel)

    const INSIDE_LEFT: Box = {x: LEFT.x + 5, y: LEFT.y + 5, w: 10, h: 10}
    const COVER_JOINED = 1
    const covered = readSideFrames({
      paired: readPairedFrames({
        pairs: [pair('1:1', 'left'), pair('1:1', 'inner', COVER_JOINED)],
        dom: {
          root: dom.root,
          byKey: {page: dom.root, left: element('left', LEFT), inner: element('inner', INSIDE_LEFT)},
        },
      }),
      origin: ORIGIN,
      pageScale: ACTUAL_SIZE,
      fom: halfStated(),
      region: '1:0',
      designScale: ACTUAL_SIZE,
    })
    const underTheCover = readImageLevels({
      looks: [{...sameScale(inside(INSIDE_LEFT)), frames: covered.frames}],
      compare: comparePixels,
      tolerances: MEASURED_TOLERANCES,
    })

    expect(
      covered.frames.map((one) => one.target.key),
      'the element the cover is anchored at is the only one the design states a box for',
    ).toEqual(['left'])
    expect(
      underTheCover.readings.map((one) => [one.target.key, one.differing]),
      'the pixels of the element the cover carried the design node down to are weighed under the pair it anchors',
    ).toEqual([['left', INSIDE_LEFT.w * INSIDE_LEFT.h]])
    expect(
      sayWhatNoCropWasCutFor(covered),
      'the answer says a cover carried a design node down rather than dropping the element in silence',
    ).toEqual([expect.stringContaining('1 of the pairs this region was read through are page elements a cover')])
  })

  it('leaves the text out of the comparison and says what it left: each side scaled by the picture it was taken at, the glyph boxes where the page stated them and the whole element where it stated none, nothing at all where the region draws no text, the design side unread where no design tree reached the pass, a difference outside every text box still reported, and nothing weighed rather than nothing found where the text covers every pixel', () => {
    const DOUBLE = 2
    const HALF = 0.5
    const WRITTEN_IN_THE_DESIGN: Box = {x: DESIGN_ORIGIN.x + 40, y: DESIGN_ORIGIN.y + 10, w: 30, h: 30}
    const scaledTyped = {...designFrame('1:1', WRITTEN_IN_THE_DESIGN), kind: 'text'} as const
    const scaledRegion = {...designFrame('1:0', {...DESIGN_ORIGIN, w: SIDE, h: SIDE}), children: [scaledTyped]}
    const scaledWritten: DomNode = {...element('left', LEFT), text: 'Starter'}

    const scaled = readTextRegions({
      dom: {root: dom.root, byKey: {page: dom.root, left: scaledWritten, right: element('right', RIGHT)}},
      fom: {root: scaledRegion, byKey: {'1:0': scaledRegion, '1:1': scaledTyped}},
      region: '1:0',
      origin: ORIGIN,
      pageScale: DOUBLE,
      designScale: HALF,
    })

    expect(
      scaled.read === 'boxes' ? scaled.inPicture : [],
      'each side is scaled by the picture it was taken at, rather than both being put at one',
    ).toEqual([
      {x: LEFT.x * DOUBLE, y: LEFT.y * DOUBLE, w: LEFT.w * DOUBLE, h: LEFT.h * DOUBLE},
      {
        x: (WRITTEN_IN_THE_DESIGN.x - DESIGN_ORIGIN.x) * HALF,
        y: (WRITTEN_IN_THE_DESIGN.y - DESIGN_ORIGIN.y) * HALF,
        w: WRITTEN_IN_THE_DESIGN.w * HALF,
        h: WRITTEN_IN_THE_DESIGN.h * HALF,
      },
    ])

    const GLYPHS = {x: 15, y: 15, w: 20, h: 20}
    const left = look(sameScale(inside(GLYPHS), drawing([LEFT])))

    expect(left.unread).toEqual([])
    expect(left.differences, 'every differing pixel sat inside a box a text node owns').toEqual([])
    expect(left.text).toEqual([
      {
        level: 'shot',
        at: {model: 'fom', key: '1:0'},
        left: 'out',
        pixels: LEFT.w * LEFT.h,
        differing: GLYPHS.w * GLYPHS.h,
        reason: 'the box of every node that draws its own text',
      },
    ])
    expect(
      left.readings.find((reading) => reading.target.key === 'left'),
      'the pair whose whole box was left out still carries its box, with nothing weighed in it and everything left out',
    ).toMatchObject({pixels: NONE, differing: NONE, excluded: LEFT.w * LEFT.h})

    const beyond = look(sameScale(inside(OUTSIDE), drawing([LEFT])))

    expect(beyond.unread).toEqual([])
    expect(
      beyond.differences.map((difference) => ({target: difference.target, box: difference.box})),
      'a difference that falls outside every text box is still reported, with what was left out counted beside it',
    ).toEqual([{target: null, box: OUTSIDE}])
    expect(beyond.text).toMatchObject([{left: 'out', pixels: LEFT.w * LEFT.h, differing: NONE}])

    const unreadSide = look(sameScale(inside({x: 15, y: 15, w: 20, h: 20}), TEXT_UNREAD))

    expect(unreadSide.differences.map((difference) => difference.target)).toEqual([{model: 'dom', key: 'left'}])
    expect(
      unreadSide.text,
      'where the design side of the region was not read the text is unread, which is not none left out',
    ).toEqual([
      {
        level: 'shot',
        at: {model: 'fom', key: '1:0'},
        left: 'unread',
        reason: 'the design side of this region was not read here',
      },
    ])
    expect(
      unreadSide.readings.every((reading) => reading.excluded === null),
      'a pair states that it does not know what was left out of it, rather than that nothing was',
    ).toBe(true)

    const STATED_GLYPHS: Box = {x: 12, y: 14, w: 9, h: 6}
    const glyphWritten: DomNode = {...element('left', LEFT), text: 'Starter', textBoxes: [STATED_GLYPHS]}
    const glyphBlank: DomNode = {...element('right', RIGHT), textBoxes: []}
    const glyphRegion = designFrame('1:0', {x: 200, y: 300, w: SIDE, h: SIDE})

    const glyphs = readTextRegions({
      dom: {root: dom.root, byKey: {page: dom.root, left: glyphWritten, right: glyphBlank}},
      fom: {root: glyphRegion, byKey: {'1:0': glyphRegion}},
      region: '1:0',
      origin: ORIGIN,
      pageScale: ACTUAL_SIZE,
      designScale: ACTUAL_SIZE,
    })

    expect(
      glyphs.read === 'boxes' ? glyphs.inPicture : [],
      'the glyphs sit inside the element, so the element box is not what is left out, and a node that draws no text of its own contributes nothing rather than its box',
    ).toEqual([STATED_GLYPHS])
    expect(glyphs.read === 'boxes' ? glyphs.reason : '').toContain('the boxes the page stated for the glyphs')
    expect(
      glyphs.read === 'boxes' ? glyphs.reason : '',
      'a reader of a run that narrowed to the glyphs is not told the whole element was left out',
    ).not.toContain('stated no glyph boxes')

    const unstatedWritten: DomNode = {...element('left', LEFT), text: 'Starter', textBoxes: null}
    const fallbackRegion = designFrame('1:0', {x: 200, y: 300, w: SIDE, h: SIDE})

    const fallback = readTextRegions({
      dom: {root: dom.root, byKey: {page: dom.root, left: unstatedWritten, right: element('right', RIGHT)}},
      fom: {root: fallbackRegion, byKey: {'1:0': fallbackRegion}},
      region: '1:0',
      origin: ORIGIN,
      pageScale: ACTUAL_SIZE,
      designScale: ACTUAL_SIZE,
    })

    expect(
      fallback.read === 'boxes' ? fallback.inPicture : [],
      'nobody read the glyph boxes of this node, so the whole box of the element it draws its text in is what is left out',
    ).toEqual([LEFT])
    expect(fallback.read === 'boxes' ? fallback.reason : '').toContain('stated no glyph boxes')
    expect(
      fallback.read === 'boxes' ? fallback.reason : '',
      'the reason says the box of the element was left out, which is what makes this run the weaker evidence of the two',
    ).toContain('whatever is painted behind that text')

    const blankRegion = designFrame('1:0', {x: 200, y: 300, w: SIDE, h: SIDE})
    const readFor = (byKey: Record<string, DomNode>) =>
      readTextRegions({
        dom: {root: dom.root, byKey},
        fom: {root: blankRegion, byKey: {'1:0': blankRegion}},
        region: '1:0',
        origin: ORIGIN,
        pageScale: ACTUAL_SIZE,
        designScale: ACTUAL_SIZE,
      })

    const glyphsRead = readFor({
      page: {...dom.root, textBoxes: []},
      left: {...element('left', LEFT), textBoxes: []},
      right: {...element('right', RIGHT), textBoxes: []},
    })
    const glyphsNeverRead = readFor({page: dom.root, left: element('left', LEFT), right: element('right', RIGHT)})

    for (const [reading, named] of [
      [glyphsRead, 'a page that read its glyphs and found no node drawing any'],
      [glyphsNeverRead, 'a page whose glyphs nobody read, holding no node that draws text either'],
    ] as const) {
      expect(reading.read === 'boxes' ? reading.inPicture : [null], `${named} leaves nothing out`).toEqual([])
      expect(
        reading.read === 'boxes' ? reading.reason : '',
        `${named} does not claim the boxes the page stated for its glyphs were left out, because none were`,
      ).not.toContain('the boxes the page stated for the glyphs')
      expect(
        reading.read === 'boxes' ? reading.reason : '',
        `${named} does not claim the box of an element was left out either, because none was`,
      ).not.toContain('the whole box of each such node was left out')
      expect(reading.read === 'boxes' ? reading.reason : '').toContain(
        'no node of the page region draws text of its own',
      )
    }

    const namedWritten = (key: string, box: Box): DomNode => ({...element(key, box), text: 'Starter'})
    const namedTyped = (key: string, box: Box): FomNode => ({
      key,
      fingerprint: null,
      name: key,
      kind: 'text',
      box,
      text: null,
      fills: [],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      ink: null,
      variants: {},
      clips: null,
      radius: null,
      children: [],
    })
    const NAMED_IN_THE_DESIGN: Box = {x: 240, y: 310, w: 30, h: 30}
    const namedRegion: FomNode = {
      ...namedTyped('1:0', {x: 200, y: 300, w: SIDE, h: SIDE}),
      kind: 'frame',
      children: [namedTyped('1:1', NAMED_IN_THE_DESIGN)],
    }
    const named = readTextRegions({
      dom: {root: dom.root, byKey: {page: dom.root, left: namedWritten('left', LEFT), right: element('right', RIGHT)}},
      fom: {root: namedRegion, byKey: {'1:0': namedRegion}},
      region: '1:0',
      origin: ORIGIN,
      pageScale: DOUBLE,
      designScale: DOUBLE,
    })

    expect(named.read).toBe('boxes')
    expect(
      named.read === 'boxes' ? named.inPicture : [],
      'the box of every node that draws its own text on the page and of every text node the design region holds is named, each at the scale its picture was taken at',
    ).toEqual([
      {x: LEFT.x * DOUBLE, y: LEFT.y * DOUBLE, w: LEFT.w * DOUBLE, h: LEFT.h * DOUBLE},
      {
        x: (NAMED_IN_THE_DESIGN.x - namedRegion.box.x) * DOUBLE,
        y: (NAMED_IN_THE_DESIGN.y - namedRegion.box.y) * DOUBLE,
        w: NAMED_IN_THE_DESIGN.w * DOUBLE,
        h: NAMED_IN_THE_DESIGN.h * DOUBLE,
      },
    ])

    const noTree = readTextRegions({
      dom,
      fom: null,
      region: '1:0',
      origin: ORIGIN,
      pageScale: ACTUAL_SIZE,
      designScale: ACTUAL_SIZE,
    })

    expect(noTree.read, 'where no design tree reached the pass the design side is unread, not textless').toBe('unread')
    expect(noTree.read === 'unread' ? noTree.reason : '').toContain('was not read')

    const WHOLE: Box = {x: NONE, y: NONE, w: SIDE, h: SIDE}
    const covered = look(sameScale(inside(LEFT), drawing([WHOLE])))

    expect(
      covered.unread,
      'a comparison that weighed nothing is not a comparison that found nothing, so it says so in its own field instead of answering against a rate of one',
    ).toEqual([
      {
        level: 'shot',
        at: {model: 'fom', key: '1:0'},
        reason: expect.stringContaining('nothing was weighed here'),
      },
    ])
    expect(covered.differences, 'nothing was weighed, so nothing is reported').toEqual([])
    expect(covered.text).toEqual([
      {
        level: 'shot',
        at: {model: 'fom', key: '1:0'},
        left: 'out',
        pixels: SIDE * SIDE,
        differing: LEFT.w * LEFT.h,
        reason: 'the box of every node that draws its own text',
      },
    ])
    expect(
      covered.readings.map((reading) => [reading.target.key, reading.pixels, reading.excluded]),
      'the pairs keep their boxes so their crops survive, each saying nothing was weighed in it and how much was left out of it',
    ).toEqual([
      ['left', NONE, LEFT.w * LEFT.h],
      ['right', NONE, RIGHT.w * RIGHT.h],
    ])
  })

  it('names an asset candidate only where the page loaded a file the design does not state', () => {
    const STATED = '/art/hero.png'
    const mark = (source: string): Mark => ({kind: 'image', source, natural: {w: 30, h: 30}, decorative: false})
    const framed = (key: string, box: Box, marks: readonly Mark[]): DomNode => ({...element(key, box), marks})
    const painted = (key: string): FomNode => ({
      key,
      fingerprint: null,
      name: key,
      kind: 'image',
      box: LEFT,
      text: null,
      fills: [{layer: 'image', source: STATED, fit: 'cover', repeat: false}],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      ink: null,
      variants: {},
      clips: null,
      radius: null,
      children: [],
    })
    const marked: Tree<DomNode> = {
      ...dom,
      byKey: {
        ...dom.byKey,
        left: framed('left', LEFT, [mark('/art/placeholder.png')]),
        right: framed('right', RIGHT, [mark(STATED)]),
      },
    }
    const fom: Tree<FomNode> = {root: painted('1:1'), byKey: {'1:1': painted('1:1'), '1:2': painted('1:2')}}

    expect(readAssetCandidates({pairs, dom: marked, fom})).toEqual([
      {
        frame: {target: {model: 'dom', key: 'left'}, design: {model: 'fom', key: '1:1'}, box: LEFT},
        stated: STATED,
        loaded: '/art/placeholder.png',
      },
    ])
  })

  it('names as artwork only what the page draws from an asset and the design states artwork at, leaves the stroke the design states inside it in, and names a box the two sides state apart as apart', () => {
    const STATED = '/art/hero.png'
    const INSIDE_STROKE = 2
    const BOTH_EDGES = 2
    const FULLY = 1
    const AWAY = 5
    const mark = (source: string): Mark => ({kind: 'image', source, natural: {w: 60, h: 60}, decorative: false})
    const framed = (key: string, box: Box, marks: readonly Mark[]): DomNode => ({...element(key, box), marks})
    const drawnArtwork = (key: string, box: Box): FomNode => ({
      ...designFrame(key, box),
      kind: 'image',
      fills: [{layer: 'image', source: STATED, fit: 'cover', repeat: false}],
      stroke: {
        align: 'inside',
        weight: INSIDE_STROKE,
        sides: null,
        paints: [{layer: 'solid', color: {r: NONE, g: NONE, b: NONE, a: FULLY, token: null}}],
      },
    })
    const held = (box: Box): Box => ({x: DESIGN_ORIGIN.x + box.x, y: DESIGN_ORIGIN.y + box.y, w: box.w, h: box.h})
    const left = drawnArtwork('1:1', held(LEFT))
    const right = drawnArtwork('1:2', held({...RIGHT, x: RIGHT.x + AWAY}))
    const region = {...designFrame('1:0', {...DESIGN_ORIGIN, w: SIDE, h: SIDE}), children: [left, right]}
    const fom: Tree<FomNode> = {root: region, byKey: {'1:0': region, '1:1': left, '1:2': right}}
    const marked: Tree<DomNode> = {
      ...dom,
      byKey: {
        ...dom.byKey,
        left: framed('left', LEFT, [mark(STATED)]),
        right: framed('right', RIGHT, [mark(STATED)]),
      },
    }
    const reading = readArtworkRegions({
      frames: sideFrames(fom).frames,
      dom: marked,
      fom,
      region: '1:0',
      origin: ORIGIN,
      pageScale: ACTUAL_SIZE,
      designScale: ACTUAL_SIZE,
    })

    expect(
      reading.read,
      'the design was read, so the channel states what it found rather than that it read nothing',
    ).toBe('candidates')
    expect(
      reading.read === 'candidates' ? reading.candidates.map((one) => [one.design.key, one.boxes, one.interior]) : [],
      'the interior left out is the page box inset by the stroke the design states inside it, and a box the two sides state apart is named apart',
    ).toEqual([
      [
        '1:1',
        'one',
        {
          x: LEFT.x + INSIDE_STROKE,
          y: LEFT.y + INSIDE_STROKE,
          w: LEFT.w - INSIDE_STROKE - INSIDE_STROKE,
          h: LEFT.h - INSIDE_STROKE - INSIDE_STROKE,
        },
      ],
      [
        '1:2',
        'apart',
        {
          x: RIGHT.x + INSIDE_STROKE,
          y: RIGHT.y + INSIDE_STROKE,
          w: RIGHT.w - INSIDE_STROKE - INSIDE_STROKE,
          h: RIGHT.h - INSIDE_STROKE - INSIDE_STROKE,
        },
      ],
    ])
    expect(
      readArtworkRegions({
        frames: sideFrames(fom).frames,
        dom,
        fom,
        region: '1:0',
        origin: ORIGIN,
        pageScale: ACTUAL_SIZE,
        designScale: ACTUAL_SIZE,
      }),
      'a node the page paints with a fill of its own and draws no asset at is no artwork of this channel, so nothing of it is left out of the comparison',
    ).toMatchObject({read: 'candidates', candidates: []})
    expect(
      readArtworkRegions({
        frames: frames(),
        dom: marked,
        fom: null,
        region: '1:0',
        origin: ORIGIN,
        pageScale: ACTUAL_SIZE,
        designScale: ACTUAL_SIZE,
      }),
      'a region whose design side was not read states that it was not read, and leaves nothing out on either side',
    ).toMatchObject({read: 'unread'})

    const wrapping = (key: string, box: Box, drawn: Box): DomNode => ({
      ...element(key, box),
      children: [{...element(`${key}-drawn`, drawn), marks: [mark(STATED)]}],
    })
    const candidateKeys = (page: DomNode) =>
      readArtworkRegions({
        frames: sideFrames(fom).frames,
        dom: {...dom, byKey: {...dom.byKey, left: page, right: framed('right', RIGHT, [mark(STATED)])}},
        fom,
        region: '1:0',
        origin: ORIGIN,
        pageScale: ACTUAL_SIZE,
        designScale: ACTUAL_SIZE,
      })

    expect(
      candidateKeys(wrapping('left', LEFT, LEFT)),
      'an element that draws no asset of its own, whose descendant draws one over its whole box, is the artwork the design node is paired to',
    ).toMatchObject({read: 'candidates', candidates: [{design: {key: '1:1'}}, {design: {key: '1:2'}}]})
    expect(
      candidateKeys(wrapping('left', LEFT, {...LEFT, w: LEFT.w - INSIDE_STROKE})),
      'a descendant painting over part of the paired box and no more leaves the element it sits in no artwork of this channel, whatever the design states there',
    ).toMatchObject({read: 'candidates', candidates: [{design: {key: '1:2'}}]})

    const wide = {x: LEFT.x, y: LEFT.y, w: LEFT.w * BOTH_EDGES, h: LEFT.h * BOTH_EDGES}
    const oversized = framed('left', wide, [mark(STATED)])
    const clip: DomNode = {...element('clip', LEFT), children: [oversized]}
    const root: DomNode = {...element('page', {x: NONE, y: NONE, w: SIDE, h: SIDE}), children: [clip]}

    expect(
      readArtworkRegions({
        frames: sideFrames(fom).frames,
        dom: {root, byKey: {page: root, clip, left: oversized, right: framed('right', RIGHT, [])}},
        fom,
        region: '1:0',
        origin: ORIGIN,
        pageScale: ACTUAL_SIZE,
        designScale: ACTUAL_SIZE,
      }),
      'an asset drawn at its own size inside a box that clips it is read at the box it paints into, which is its own box narrowed to the ancestors it sits in',
    ).toMatchObject({read: 'candidates', candidates: [{design: {key: '1:1'}, inPage: LEFT, boxes: 'one'}]})
  })
})

describe('a pair says whether its two crops were cut of the same thing, not merely to the same size', () => {
  const CHANNELS = 4
  const SIDE = 60
  const OPAQUE = 255
  const WHITE = 255
  const BLACK = 0
  const NONE = 0
  const STEP = 1
  const MARK: Box = {x: 12, y: 10, w: 24, h: 8}
  const LOWER = 10

  const drawn = (mark: Box | null) => {
    const data = new Uint8Array(SIDE * SIDE * CHANNELS)
    for (let y = NONE; y < SIDE; y += STEP)
      for (let x = NONE; x < SIDE; x += STEP) {
        const at = (y * SIDE + x) * CHANNELS
        const inside = mark !== null && x >= mark.x && x < mark.x + mark.w && y >= mark.y && y < mark.y + mark.h
        data.fill(inside ? BLACK : WHITE, at, at + CHANNELS - STEP)
        data[at + CHANNELS - STEP] = OPAQUE
      }
    return {width: SIDE, height: SIDE, data}
  }

  const movedDown = (box: Box, by: number): Box => ({...box, y: box.y + by})

  it('answers no offset, and nothing better off it, for two crops cut of the same element', () => {
    const registered = readRegistration({page: drawn(MARK), design: drawn(MARK)})

    expect(registered.put, 'two crops with edges of their own are measured against each other').toBe('measured')
    expect(
      registered.put === 'measured' ? [registered.dx, registered.dy] : null,
      'the crops of one element sit on one grid, so neither axis is offset',
    ).toEqual([NONE, NONE])
    expect(
      registered.put === 'measured' ? registered.atOffset === registered.atZero : null,
      'no offset within the window agrees better than none at all',
    ).toBe(true)
  })

  it('answers the offset, and a better agreement at it than at none, for two crops whose content sits apart', () => {
    const registered = readRegistration({page: drawn(MARK), design: drawn(movedDown(MARK, LOWER))})

    expect(
      registered.put === 'measured' ? registered.dy : null,
      'the page crop carries its mark where the design crop carries it ten rows lower, and the offset says so',
    ).toBe(-LOWER)
    expect(registered.put === 'measured' ? registered.dx : null, 'neither crop is moved across').toBe(NONE)
    expect(
      registered.put === 'measured' ? registered.atOffset > registered.atZero : null,
      'the agreement at that offset is above the agreement at none, which is what names the two misregistered',
    ).toBe(true)
  })

  it('says it read nothing, with the reason, where a crop carries no edge of its own, rather than answering an offset of zero', () => {
    const registered = readRegistration({page: drawn(MARK), design: drawn(null)})

    expect(registered.put, 'a crop with nothing in it is not a crop in register').toBe('unread')
    expect(
      registered.put === 'unread' ? registered.reason : '',
      'the reason says a crop carries no edge, so an offset of zero would claim an agreement nothing was read for',
    ).toBe(A_CROP_IS_UNMARKED)
  })
})

describe('a crop holds what the design states paints outside the box, so a finding about it can be seen', () => {
  const NONE = 0

  const BOX = {x: 100, y: 100, w: 200, h: 120}

  const PAGE_SCALE = 1

  const DESIGN_SCALE = 0.5

  const WIDE = 1000

  const SHADOW: FomShadow = {
    layer: 'drop-shadow',
    x: 0,
    y: 10,
    blur: 7.5,
    spread: 0,
    color: {r: NONE, g: NONE, b: NONE, a: 0.1, token: null},
  }

  const stating = (effects: readonly FomEffect[]): FomNode => ({
    key: '1:1',
    fingerprint: null,
    name: 'Card',
    kind: 'frame',
    box: BOX,
    clips: null,
    radius: null,
    text: null,
    fills: [],
    stroke: null,
    effects,
    opacity: null,
    autoLayout: null,
    reflow: null,
    sizing: null,
    constraints: null,
    variables: {},
    ink: null,
    variants: {},
    children: [],
  })

  const cutAt = (box: Box) => ({inPage: box, inDesign: box})

  const roomFor = (side: number) => ({page: {width: side, height: side}, design: {width: side, height: side}})

  it('grows each crop by the reach the shadow the design states has, scaled in its own picture rather than in the other one', () => {
    const grown = grownToHold({
      cut: cutAt(BOX),
      outside: paintedOutside(stating([SHADOW])),
      within: roomFor(WIDE),
      scales: {page: PAGE_SCALE, design: DESIGN_SCALE},
    })

    expect(
      grown.grew.grew === 'whole' ? grown.grew.outside : null,
      'a drop-shadow ten below with a blur of seven and a half reaches that far below the box and the blur alone to the sides, and nothing above',
    ).toEqual({top: NONE, right: 7.5, bottom: 17.5, left: 7.5})
    expect(
      [grown.inPage.y, grown.inPage.h],
      'the page picture is at one to one, so the page crop grows by the reach itself',
    ).toEqual([BOX.y, BOX.h + 17.5])
    expect(
      [grown.inDesign.y, grown.inDesign.h],
      'the design picture covers the same frame at half the scale, so the same reach is half as many pixels there and the two crops still name one region',
    ).toEqual([BOX.y, BOX.h + 8.75])
    expect(
      grownToHold({
        cut: cutAt(BOX),
        outside: paintedOutside(stating([])),
        within: roomFor(WIDE),
        scales: {page: PAGE_SCALE, design: DESIGN_SCALE},
      }),
      'a node the design states nothing outside its box for is cut at the box itself, with no padding of any kind',
    ).toMatchObject({inPage: BOX, inDesign: BOX, grew: {grew: 'nothing'}})
    const unstated = grownToHold({
      cut: cutAt(BOX),
      outside: paintedOutside(stating([{...SHADOW, spread: null}])),
      within: roomFor(WIDE),
      scales: {page: PAGE_SCALE, design: DESIGN_SCALE},
    })

    expect(
      unstated.grew.grew,
      'a shadow the design states no spread for reaches a distance nothing states, so a crop grown by the blur alone is not a crop that showed the whole shadow',
    ).toBe('unstated')
    expect(
      unstated.grew.grew === 'unstated' ? unstated.grew.outside : null,
      'it still grows by every part of that reach the design does state, which is the blur against the offset',
    ).toEqual({top: NONE, right: 7.5, bottom: 17.5, left: 7.5})
    expect(
      unstated.grew.grew === 'unstated' ? unstated.grew.unstated.join('') : '',
      'and names the part it could not grow by, so this crop is not read as one that holds the whole of its subject',
    ).toContain('states no spread for that drop-shadow')
  })

  it('holds the reach as far as the two pictures go and says what their edge cut away, rather than looking like a crop that showed it all', () => {
    const TIGHT = BOX.y + BOX.h + 4

    const grown = grownToHold({
      cut: cutAt(BOX),
      outside: paintedOutside(stating([SHADOW])),
      within: {page: {width: WIDE, height: TIGHT}, design: {width: WIDE, height: WIDE}},
      scales: {page: PAGE_SCALE, design: DESIGN_SCALE},
    })

    expect(grown.grew.grew, 'a crop cut at the edge of a picture is not a crop that showed its subject').toBe('short')
    expect(
      grown.grew.grew === 'short' ? grown.grew.held.bottom : null,
      'the page picture ends four rows under the box, so four of the seventeen and a half below are all either crop holds',
    ).toBe(4)
    expect(
      [grown.inPage.h, grown.inDesign.h],
      'both crops hold those four, each in its own scale, so the two still name one region',
    ).toEqual([BOX.h + 4, BOX.h + 2])
    expect(
      grown.grew.grew === 'short' ? grown.grew.reason : '',
      'the reason says what the edge cut away, so a reader can tell this crop from one that shows the whole shadow',
    ).toContain('does not show the whole of what the finding is about')
  })
})
