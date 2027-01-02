import {Effect, Result} from 'effect'
import type {Ref} from '../model/ref.js'
import type {Edge} from '../model/edge.js'
import type {Subpixel} from './subpixel.js'
import type {Box} from '../model/geometry.js'
import type {AssetRole} from '../model/row.js'
import {decodeImage} from '../raster/decode.js'
import type {Compare, Mask} from './renders.js'
import {ImageStore} from '../services/images.js'
import {imageDigest} from '../identity/hashes.js'
import type {Revision} from '../model/mapping.js'
import {type Grew, grownToHold} from './outside.js'
import type {Deadline, Tree} from '../model/tree.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {PutAtTheWidth} from './picture-width.js'
import type {AssetProducer, Shot} from '../model/shot.js'
import {DesignSource} from '../services/design-source.js'
import type {CallerSession} from '../services/session.js'
import type {AssetName, ImageRef} from '../model/image.js'
import {type PageShot, PageShots} from '../services/page-shots.js'
import type {DomNode, FomNode, Tolerances} from '../model/nodes.js'
import {CHANNELS, createRaster, type Pixels, writePng} from '../raster/raster.js'
import {comparePixels, type Difference, type Outside, type Uncompared} from '../raster/compare.js'
import type {
  DesignRef,
  Looked,
  LookedArtwork,
  LookedCompared,
  LookedCut,
  LookedDifference,
  LookedSide,
  LookedText,
  LookLevel,
  PageRef,
  Pictured,
  Region,
} from '../tools/schemas.js'
import {
  atOneScale,
  type ExportBox,
  type Look,
  type Looking,
  NO_CROP_TO_MEASURE,
  type PairReading,
  readArtworkRegions,
  readImageLevels,
  readPairedFrames,
  readRegionExportBox,
  readRegistration,
  readSideFrames,
  readTextRegions,
  type Registered,
  sayWhatNoCropWasCutFor,
  type SideFrames,
} from './image-levels.js'

const SHOT: LookLevel = 'shot'

const SHOT_SCALE = 1

const THOUSANDTHS = 1000

const NOTHING = 0

const ONE = 1

const ALPHA = 3

const SHOWN = 255

const RED = 0

const FLAT = 128

const THE_PAGE = 'the page'

const UNPAIRED = 'the region under check is not paired to a node this page renders'

const UNRENDERED = 'the page no longer renders the node the region is paired to'

const UNMIRRORED =
  'the page answered with readings taken in a mirror of it at other widths and none of the page itself, so no reading names the boxes the pixels of a picture of this page fall in'

const UNSTATED =
  'the design region states no width, so the scale of the picture exported for it cannot be established and the two pictures cannot be compared'

const UNBOXED =
  'the design read holds no node at the key this region names, so the box the picture exported for it covers could not be read and the two pictures cannot be put on one grid'

const UNINKED =
  'the box the picture exported for this region covers is no wider than nothing, so the scale of that picture cannot be established and the two pictures cannot be compared'

const INK: ExportBox['reads'] = 'ink'

const AN_EXPORT_COVERS_THE_INK =
  'Figma exports a node at its absoluteRenderBounds, so this picture covers the ink of the region and not the box it is laid out in, and every crop of it is registered against that ink box'

const NO_INK_BOX_WAS_STATED =
  'this design read states no render box on the region, so the box it is laid out in is what every crop of this picture is registered against, which is the right box only where the region paints nothing past it'

type PictureBox = ExportBox | {readonly refused: string}

const readPictureBox = (input: {readonly fom: Tree<FomNode> | null; readonly region: string}): PictureBox => {
  const read = readRegionExportBox(input)
  if (read === null) return {refused: UNBOXED}
  return read.box.w <= NOTHING ? {refused: UNINKED} : read
}

const sayWhichBoxThePictureCovers = (input: {
  readonly at: Said
  readonly exportBox: ExportBox
  readonly statedWidth: number
}): Effect.Effect<void> =>
  Log.debug('design states which box of the design region the picture it exports covers', {
    ...input.at,
    reads: input.exportBox.reads,
    box: boxSaid(input.exportBox.box),
    statedWidth: input.statedWidth,
    why: input.exportBox.reads === INK ? AN_EXPORT_COVERS_THE_INK : NO_INK_BOX_WAS_STATED,
  })

type LookRole = Exclude<AssetRole, 'drawn'>

const EMPTY_MASK: Mask = {width: NOTHING, height: NOTHING, differs: new Uint8Array(NOTHING)}

const PAGE_ROLE: LookRole = 'page'

const DESIGN_ROLE: LookRole = 'design'

const DIFFERENCE_ROLE: LookRole = 'difference'

const BOTH_SIDES: readonly LookRole[] = [PAGE_ROLE, DESIGN_ROLE]

const BOTH_SIDES_AND_THE_DIFFERENCE: readonly LookRole[] = [PAGE_ROLE, DESIGN_ROLE, DIFFERENCE_ROLE]

const UNCROPPED =
  'the box the pair was read at falls outside the pictures the comparison covered, so nothing was cropped'

const sized = (one: Pixels): string => `${String(one.width)} by ${String(one.height)}`

const boxSaid = (box: Box): string => `${String(box.w)} by ${String(box.h)} at ${String(box.x)}, ${String(box.y)}`

const holdsTheBox = (input: {readonly box: Box; readonly picture: Pixels}): boolean =>
  input.box.x >= NOTHING &&
  input.box.y >= NOTHING &&
  input.box.x + input.box.w <= input.picture.width &&
  input.box.y + input.box.h <= input.picture.height

const sayTheDesignBoxFallsOutside = (input: {readonly box: Box; readonly picture: Pixels}): string =>
  `the design picture is ${sized(input.picture)} pixels and the box this pair names in it is ${boxSaid(input.box)}, which falls outside, so a crop cut there would picture somewhere else: the two sides of this pair cannot be put on one grid, and no crop of it was kept rather than two a reader cannot set side by side`

const UNWEIGHED =
  'the levels weighed no pixels of this region, so nothing is known about how much of it the boxes of text-bearing nodes cover'

const NO_ARTWORK_WEIGHED =
  'the levels weighed no pixels of this region, so nothing is known about how much of it the interiors of the artwork the page draws cover'

const UNREAD_FOR_HALF_A_PIXEL =
  'the levels read no difference of this region, so nothing is known about how much of it a displacement of less than one pixel accounts for'

const leftOutOfTheComparison = (looking: Looking): LookedText => {
  const [first] = looking.text
  if (first === undefined) return {left: 'unread', reason: UNWEIGHED}
  return first.left === 'unread'
    ? {left: 'unread', reason: first.reason}
    : {left: 'out', pixels: first.pixels, differing: first.differing, reason: first.reason}
}

const artworkLeftOutOfTheComparison = (looking: Looking): LookedArtwork => {
  const [first] = looking.artwork
  if (first === undefined) return {left: 'unread', reason: NO_ARTWORK_WEIGHED}
  return first.left === 'unread'
    ? {left: 'unread', reason: first.reason}
    : {
        left: 'out',
        pixels: first.pixels,
        differing: first.differing,
        reason: first.reason,
        seen: first.seen.map((seen) => ({
          target: seen.candidate.target,
          design: seen.candidate.design,
          drawn: seen.candidate.drawn,
          stated: seen.candidate.stated,
          box: {page: seen.candidate.inPage, design: seen.candidate.inDesign},
          interior: seen.candidate.interior,
          agrees: seen.agrees,
        })),
      }
}

const halfAPixelOfTheComparison = (looking: Looking): Subpixel => {
  const [first] = looking.subpixel
  return first === undefined ? {read: 'unread', reason: UNREAD_FOR_HALF_A_PIXEL} : first.read
}

const paintedDifference = (mask: Mask): Pixels => {
  const data = new Uint8Array(mask.width * mask.height * CHANNELS)
  for (let at = NOTHING; at < mask.differs.length; at += ONE) {
    if (mask.differs[at] === NOTHING) continue
    data[at * CHANNELS + RED] = SHOWN
    data[at * CHANNELS + ALPHA] = SHOWN
  }
  return {width: mask.width, height: mask.height, data}
}

const withoutWhatWasLeftOut = (input: {
  readonly picture: Pixels
  readonly boxes: readonly Box[]
  readonly from: Box
}): Pixels => {
  const {boxes, from, picture} = input
  const data = new Uint8Array(picture.data)
  for (const box of boxes) {
    const left = Math.max(NOTHING, Math.round(box.x - from.x))
    const top = Math.max(NOTHING, Math.round(box.y - from.y))
    const right = Math.min(picture.width, Math.round(box.x + box.w - from.x))
    const bottom = Math.min(picture.height, Math.round(box.y + box.h - from.y))
    for (let y = top; y < bottom; y += ONE)
      for (let x = left; x < right; x += ONE) {
        const at = (y * picture.width + x) * CHANNELS
        data.fill(FLAT, at, at + CHANNELS - ONE)
        data[at + ALPHA] = SHOWN
      }
  }
  return {width: picture.width, height: picture.height, data}
}

export const maskedBy =
  (deltaE2000: number): Compare =>
  (page, design) => {
    const compared = comparePixels({page, design, deltaE2000})
    if (compared === null) return EMPTY_MASK
    const {mask} = compared
    const differs = new Uint8Array(mask.width * mask.height)
    for (let at = NOTHING; at < differs.length; at += ONE)
      differs[at] = mask.data[at * CHANNELS + ALPHA] === NOTHING ? NOTHING : ONE
    return {width: mask.width, height: mask.height, differs}
  }

const roughly = (scale: number): string => String(Math.round(scale * THOUSANDTHS) / THOUSANDTHS)

const sayScales = (input: {
  readonly page: Shot
  readonly design: Shot
  readonly statedWidth: number
  readonly pageScale: number
  readonly designScale: number
}): string =>
  `the page region is ${String(input.page.width)} by ${String(input.page.height)} pixels taken at ${roughly(input.pageScale)}x, and the design picture is ${String(input.design.width)} by ${String(input.design.height)} pixels of a frame that states ${String(input.statedWidth)} wide, which is ${roughly(input.designScale)}x; pixel n of one picture is not pixel n of the other, so the two were not compared`

const sayItWasPutThereAndLaidOutElsewhere = (input: {readonly stated: number; readonly laidOut: number}): string =>
  `design put this page at the ${String(input.stated)} the design states and the page laid itself out ${String(Math.round(input.laidOut))} wide even so`

const sayThePageIsAtAnotherWidth = (input: {
  readonly laidOut: number
  readonly stated: number
  readonly put: PutAtTheWidth
}): string =>
  `the design frame states ${String(input.stated)} wide and the page is laid out ${String(Math.round(input.laidOut))} wide, so the two pictures are of two layouts rather than of one layout at two scales: nothing was compared, and the two sides are kept apart. ${input.put.put === 'stated' ? sayItWasPutThereAndLaidOutElsewhere({stated: input.stated, laidOut: input.laidOut}) : input.put.reason}`

const sayTheDesignSourceStatesAnotherScale = (input: {
  readonly picture: Shot
  readonly stated: number
  readonly read: number
}): string =>
  `the page states it took this picture at ${roughly(input.stated)}x and the picture is ${String(input.picture.width)} pixels wide, which over the box the reading states for this region is ${roughly(input.read)}x, so the picture’s own reading is what every page box here is scaled by`

const whyTheTwoPicturesAreOfTwoThings = (input: {
  readonly laidOut: number
  readonly stated: number
  readonly put: PutAtTheWidth
  readonly page: Shot
  readonly design: Shot
  readonly pageScale: number
  readonly designScale: number
}): string | null => {
  if (!atOneScale(input.laidOut, input.stated))
    return sayThePageIsAtAnotherWidth({laidOut: input.laidOut, stated: input.stated, put: input.put})
  if (!atOneScale(input.pageScale, input.designScale))
    return sayScales({
      page: input.page,
      design: input.design,
      statedWidth: input.stated,
      pageScale: input.pageScale,
      designScale: input.designScale,
    })
  return null
}

const sayUnframed = (input: {readonly picture: number; readonly box: number; readonly scale: number}): string =>
  `the picture of the page region is ${String(input.picture)} pixels wide while the reading the boxes come from makes it ${String(Math.round(input.box))} at the ${roughly(input.scale)}x the design was exported at, so those boxes name no part of this picture and nothing was cropped at them`

const UNCOMPARED_SIDE: Readonly<Record<'page' | 'design', string>> = {
  page: 'the page picture',
  design: 'the design picture',
}

const sayWhatOneSideLeftOut = (side: 'page' | 'design', one: Uncompared): readonly string[] => [
  ...(one.rows > NOTHING ? [`${String(one.rows)} rows below it in ${UNCOMPARED_SIDE[side]}`] : []),
  ...(one.columns > NOTHING ? [`${String(one.columns)} columns beside it in ${UNCOMPARED_SIDE[side]}`] : []),
]

const sayWhatFellOutsideTheComparison = (input: {
  readonly compared: number
  readonly page: Uncompared
  readonly design: Uncompared
}): string =>
  `the two pictures were overlapped at the corner they share, so the comparison weighed the ${String(input.compared)} pixels of the region they both cover and left ${String(input.page.pixels + input.design.pixels)} outside it, being ${[...sayWhatOneSideLeftOut('page', input.page), ...sayWhatOneSideLeftOut('design', input.design)].join(' and ')}, which no count of this answer weighs: every figure here is a floor on the difference between the two pictures and not the whole of it`

const sayWhatWasNotCompared = (input: {
  readonly compared: number
  readonly outside: Outside
}): LookedCompared['outside'] => {
  const {outside} = input
  if (outside.left === 'nothing') return outside
  return {
    ...outside,
    reason: sayWhatFellOutsideTheComparison({
      compared: input.compared,
      page: outside.page,
      design: outside.design,
    }),
  }
}

export const whatWasCompared = (input: {
  readonly difference: Difference | null
  readonly looking: Looking
  readonly scale: number
}): LookedCompared | null => {
  const {difference} = input
  const [weighed] = input.looking.weighed
  if (difference === null || weighed === undefined) return null
  return {
    region: difference.region,
    outside: sayWhatWasNotCompared({compared: difference.compared, outside: difference.outside}),
    scale: input.scale,
    differing: weighed.differing,
    unattributed: weighed.unattributed,
    text: leftOutOfTheComparison(input.looking),
    artwork: artworkLeftOutOfTheComparison(input.looking),
    subpixel: halfAPixelOfTheComparison(input.looking),
  }
}

type Producers = Readonly<Record<LookRole, AssetProducer>>

const identifyProducers = (page: Shot, design: Shot): Producers => ({
  page: page.producer,
  design: design.producer,
  difference: {
    kind: 'difference',
    implementation: 'pixelmatch',
    page: {digest: imageDigest(page.bytes), producer: page.producer},
    design: {digest: imageDigest(design.bytes), producer: design.producer},
  },
})

const pictureNames =
  (
    input: {readonly revision: Revision; readonly region: Region; readonly producers: Producers},
    picturedNode: string | null,
  ) =>
  (role: LookRole): AssetName => ({
    of: 'run',
    role,
    producer: input.producers[role],
    run: input.revision,
    region: input.region.key,
    picturedNode,
  })

type Digests = {readonly page: ImageRef; readonly design: ImageRef}

const keptOnly = (input: {
  readonly store: ImageStore
  readonly at: Said
  readonly region: Region
  readonly revision: Revision
  readonly picturedNode: string | null
  readonly roles: readonly LookRole[]
}): Effect.Effect<void> =>
  Effect.gen(function* dropTheRest() {
    const dropped = yield* Effect.result(
      input.store.keepOnly({
        run: input.revision,
        region: input.region.key,
        picturedNode: input.picturedNode,
        roles: input.roles,
      }),
    )
    if (Result.isFailure(dropped))
      yield* Log.warn(
        'design kept the pictures this check wrote and could not drop a role an earlier check of the same pairing left beside them, so a query of these pictures can answer that older one',
        {...input.at, node: input.picturedNode, cause: dropped.failure.message},
      )
  })

const keepPictures = (input: {
  readonly store: ImageStore
  readonly producers: Producers
  readonly at: Said
  readonly region: Region
  readonly revision: Revision
  readonly page: Shot
  readonly design: Shot
  readonly difference: Pixels | null
}): Effect.Effect<Digests | null> =>
  Effect.gen(function* keepThem() {
    const {design, difference, page, store} = input
    const names = pictureNames(input, null)
    const held = yield* Effect.result(
      Effect.all({
        page: store.keep({bytes: page.bytes, width: page.width, height: page.height, name: names(PAGE_ROLE)}),
        design: store.keep({bytes: design.bytes, width: design.width, height: design.height, name: names(DESIGN_ROLE)}),
        difference:
          difference === null
            ? Effect.succeed(null)
            : store.keep({
                bytes: writePng(difference),
                width: difference.width,
                height: difference.height,
                name: names(DIFFERENCE_ROLE),
              }),
      }),
    )
    if (Result.isFailure(held))
      yield* Log.warn('design compared the two pictures and could not keep them, so the answer names no digest', {
        ...input.at,
        cause: held.failure.message,
      })
    else
      yield* keptOnly({
        store,
        at: input.at,
        region: input.region,
        revision: input.revision,
        picturedNode: null,
        roles: difference === null ? BOTH_SIDES : BOTH_SIDES_AND_THE_DIFFERENCE,
      })
    const swept = yield* Effect.result(store.sweep({plan: false}))
    if (Result.isFailure(swept))
      yield* Log.warn('design could not sweep its assets after the check wrote two more, the check answers anyway', {
        ...input.at,
        cause: swept.failure.message,
      })
    return Result.isFailure(held) ? null : held.success
  })

type Pictures = {readonly page: Pixels; readonly design: Pixels; readonly difference: Pixels}

type Held = {readonly pictures: Pictured; readonly registered: Registered; readonly cut: LookedCut}

const unmeasured = (input: {readonly reason: string; readonly cut: LookedCut}): Held => ({
  pictures: {pictured: 'unread', reason: input.reason},
  registered: {put: 'unread', reason: NO_CROP_TO_MEASURE},
  cut: input.cut,
})

type Scales = {readonly page: number; readonly design: number}

const NO_CROP_GREW =
  'no crop was cut at these two boxes, so neither was grown to hold whatever the design states paints outside them; why none was cut is said in the pictures of this pair'

const uncut = (cut: {readonly inPage: Box; readonly inDesign: Box}): LookedCut => ({
  sides: 'both',
  inPage: cut.inPage,
  inDesign: cut.inDesign,
  grew: {grew: 'nothing', reason: NO_CROP_GREW},
})

const keepCrops = (input: {
  readonly store: ImageStore
  readonly producers: Producers
  readonly at: Said
  readonly region: Region
  readonly revision: Revision
  readonly pictures: Pictures
  readonly reading: PairReading
  readonly scales: Scales
  readonly leftOut: readonly Box[]
}): Effect.Effect<Held> =>
  Effect.gen(function* cropThem() {
    const {pictures, reading, store} = input
    const {cut} = reading
    if (cut.sides === 'page') return unmeasured({reason: cut.reason, cut})
    const grown = grownToHold({
      cut,
      outside: cut.outside,
      within: {page: pictures.difference, design: pictures.design},
      scales: input.scales,
    })
    const page = createRaster(pictures.page).crop(grown.inPage)
    if (page.width === NOTHING || page.height === NOTHING) return unmeasured({reason: UNCROPPED, cut: uncut(grown)})
    if (!holdsTheBox({box: cut.inDesign, picture: pictures.design})) {
      const reason = sayTheDesignBoxFallsOutside({box: cut.inDesign, picture: pictures.design})
      yield* Log.warn(
        'design read a pair whose two sides cannot be cut on one grid, so the finding there carries no picture',
        {...input.at, node: reading.target.key, cause: reason},
      )
      return unmeasured({reason, cut: uncut(cut)})
    }
    const cutAt: LookedCut = {sides: 'both', inPage: grown.inPage, inDesign: grown.inDesign, grew: grown.grew}
    const design = createRaster(pictures.design).crop(grown.inDesign)
    const difference = createRaster(pictures.difference).crop(grown.inPage)
    const registered = readRegistration({
      page: withoutWhatWasLeftOut({picture: page, boxes: input.leftOut, from: grown.inPage}),
      design: withoutWhatWasLeftOut({picture: design, boxes: input.leftOut, from: grown.inDesign}),
    })
    const names = pictureNames(input, reading.design.key)
    const held = yield* Effect.result(
      Effect.all({
        page: store.keep({bytes: page.png(), width: page.width, height: page.height, name: names(PAGE_ROLE)}),
        design: store.keep({bytes: design.png(), width: design.width, height: design.height, name: names(DESIGN_ROLE)}),
        difference: store.keep({
          bytes: difference.png(),
          width: difference.width,
          height: difference.height,
          name: names(DIFFERENCE_ROLE),
        }),
      }),
    )
    if (Result.isFailure(held)) {
      yield* Log.warn(
        'design cropped the two pictures at a pair it read and could not keep the crops, so the finding there carries no picture',
        {...input.at, node: reading.design.key, page: reading.target.key, cause: held.failure.message},
      )
      return {pictures: {pictured: 'unread', reason: held.failure.message}, registered, cut: cutAt}
    }
    yield* keptOnly({
      store,
      at: input.at,
      region: input.region,
      revision: input.revision,
      picturedNode: reading.design.key,
      roles: BOTH_SIDES_AND_THE_DIFFERENCE,
    })
    return {
      cut: cutAt,
      pictures: {
        pictured: 'crops',
        page: held.success.page.digest,
        design: held.success.design.digest,
        difference: held.success.difference.digest,
        alike: held.success.page.digest === held.success.design.digest,
      },
      registered,
    }
  })

const sayNoCropWasCut = (input: {readonly at: Said; readonly frames: SideFrames}): Effect.Effect<void> =>
  Effect.forEach(
    sayWhatNoCropWasCutFor(input.frames),
    (reason) =>
      Log.info('design cut no crop for some of the pairs of this region, and what it did compare stands', {
        ...input.at,
        reason,
      }),
    {discard: true},
  )

const NOT_WEIGHED_ON_ITS_OWN =
  'the comparison weighed the pixels this page node covers under another design node paired to it, so it read no pair here; the two sides are still cut at this node own boxes'

const framesTheComparisonLeft = (input: {
  readonly frames: SideFrames
  readonly readings: readonly PairReading[]
}): SideFrames => {
  const weighed = new Set(input.readings.map((reading) => reading.design.key))
  return {
    unmeasured: input.frames.unmeasured,
    carried: input.frames.carried,
    frames: input.frames.frames.filter((frame) => !weighed.has(frame.design.key)),
  }
}

const comparedLooked = (input: {
  readonly store: ImageStore
  readonly at: Said
  readonly region: Region
  readonly revision: Revision
  readonly target: Ref
  readonly origin: {readonly x: number; readonly y: number}
  readonly taken: {readonly page: Shot; readonly design: Shot}
  readonly pictures: {readonly page: Pixels; readonly design: Pixels}
  readonly frames: SideFrames
  readonly dom: Tree<DomNode>
  readonly fom: Tree<FomNode> | null
  readonly pageScale: number
  readonly designScale: number
  readonly tolerances: Tolerances
}): Effect.Effect<Looked> =>
  Effect.gen(function* compareThem() {
    const {at, designScale, pageScale, pictures, region, revision, store, tolerances} = input
    const producers = identifyProducers(input.taken.page, input.taken.design)
    const deltaE2000 = tolerances.color.provisionalTextAndEdgeDeltaE2000
    const difference = comparePixels({page: pictures.page, design: pictures.design, deltaE2000})
    const look: Look = {
      level: SHOT,
      at: input.target,
      origin: input.origin,
      frames: input.frames.frames,
      text: readTextRegions({
        dom: input.dom,
        fom: input.fom,
        region: region.key,
        origin: input.origin,
        pageScale,
        designScale,
      }),
      artwork: readArtworkRegions({
        frames: input.frames.frames,
        dom: input.dom,
        fom: input.fom,
        region: region.key,
        origin: input.origin,
        pageScale,
        designScale,
      }),
      taken: {
        took: 'rendered',
        page: {bitmap: pictures.page, scale: pageScale},
        design: {bitmap: pictures.design, scale: designScale},
      },
    }
    yield* sayNoCropWasCut({at, frames: input.frames})
    const looking = readImageLevels({looks: [look], compare: maskedBy(deltaE2000), tolerances})
    const [weighed] = looking.weighed
    const painted = weighed === undefined ? null : paintedDifference(weighed.mask)
    const digests = yield* keepPictures({
      producers,
      store,
      at,
      region,
      revision,
      page: input.taken.page,
      design: input.taken.design,
      difference: painted,
    })
    const cropped =
      painted === null || weighed === undefined
        ? []
        : yield* Effect.forEach(looking.readings, (reading) =>
            Effect.map(
              keepCrops({
                producers,
                store,
                at,
                region,
                revision,
                pictures: {page: pictures.page, design: pictures.design, difference: painted},
                reading,
                scales: {page: pageScale, design: designScale},
                leftOut: weighed.text,
              }),
              (held) => ({reading, held}),
            ),
          )
    const left = framesTheComparisonLeft({frames: input.frames, readings: looking.readings})
    const unweighed =
      left.frames.length === NOTHING
        ? []
        : yield* keepSides({
            producers,
            store,
            at,
            region,
            revision,
            pictures: {page: pictures.page, design: pictures.design},
            frames: left,
            reason: NOT_WEIGHED_ON_ITS_OWN,
            scales: {page: pageScale, design: designScale},
          })
    return {
      page: digests?.page.digest ?? null,
      design: digests?.design.digest ?? null,
      compared: whatWasCompared({difference, looking, scale: designScale}),
      differences: looking.differences.filter((one) => one.target !== null).map((one) => ({...one})),
      unattributed: looking.differences.filter((one) => one.target === null).map((one) => ({...one})),
      sides: [],
      unweighed: [...unweighed],
      pairs: cropped.map(({reading, held}) => ({
        level: reading.level,
        target: reading.target,
        design: reading.design,
        box: reading.box,
        cut: held.cut,
        pixels: reading.pixels,
        differing: reading.differing,
        excluded: reading.excluded,
        pictures: held.pictures,
        registered: held.registered,
      })),
      unread: looking.unread.map((one) => ({...one})),
    }
  })

type Took = {readonly page: PageShot; readonly design: Shot; readonly designScale: number} | {readonly refused: string}

const takeBothPictures = (input: {
  readonly session: CallerSession
  readonly page: PageRef
  readonly design: DesignRef
  readonly region: Region
  readonly key: string
  readonly statedWidth: number
  readonly exportBox: ExportBox
  readonly deadline: Deadline
}): Effect.Effect<Took, never, PageShots | DesignSource> =>
  Effect.gen(function* takeThem() {
    const shots = yield* PageShots
    const source = yield* DesignSource
    const exported = yield* source.shoot({
      ref: {file: input.design.file, node: input.region.key},
      scale: SHOT_SCALE,
      statedWidth: input.statedWidth,
      deadline: input.deadline,
    })
    if ('unreached' in exported) return {refused: `${exported.unreached.designSource}: ${exported.unreached.reason}`}
    const designScale = exported.shot.width / input.exportBox.box.w
    const taken = yield* Effect.result(
      shots.read({
        session: input.session,
        page: input.page,
        key: input.key,
        scale: designScale,
        deadline: input.deadline,
      }),
    )
    return Result.isFailure(taken)
      ? {refused: `${THE_PAGE}: ${taken.failure.message}`}
      : {page: taken.success, design: exported.shot, designScale}
  })

const cutApart = (input: {
  readonly store: ImageStore
  readonly at: Said
  readonly region: Region
  readonly revision: Revision
  readonly target: Ref
  readonly taken: {readonly page: Shot; readonly design: Shot}
  readonly pictures: {readonly page: Pixels; readonly design: Pixels}
  readonly frames: SideFrames
  readonly reason: string
  readonly scales: Scales
}): Effect.Effect<Looked> =>
  Effect.gen(function* cutThem() {
    const {at, region, revision, store} = input
    const producers = identifyProducers(input.taken.page, input.taken.design)
    const kept = yield* keepPictures({
      producers,
      store,
      at,
      region,
      revision,
      page: input.taken.page,
      design: input.taken.design,
      difference: null,
    })
    yield* sayNoCropWasCut({at, frames: input.frames})
    const sides = yield* keepSides({
      producers,
      store,
      at,
      region,
      revision,
      pictures: input.pictures,
      frames: input.frames,
      reason: input.reason,
      scales: input.scales,
    })
    return {
      page: kept?.page.digest ?? null,
      design: kept?.design.digest ?? null,
      compared: null,
      differences: [],
      unattributed: [],
      pairs: [],
      sides: [...sides],
      unweighed: [],
      unread: [{level: SHOT, at: input.target, reason: input.reason}],
    }
  })

export const nothingLooked = (input: {readonly reason: string; readonly at: Ref | null}): Looked => ({
  page: null,
  design: null,
  compared: null,
  differences: [],
  unattributed: [],
  pairs: [],
  sides: [],
  unweighed: [],
  unread: [{level: SHOT, at: input.at, reason: input.reason}],
})

const keepSides = (input: {
  readonly store: ImageStore
  readonly producers: Producers
  readonly at: Said
  readonly region: Region
  readonly revision: Revision
  readonly pictures: {readonly page: Pixels; readonly design: Pixels}
  readonly frames: SideFrames
  readonly reason: string
  readonly scales: Scales
}): Effect.Effect<readonly LookedSide[]> =>
  Effect.forEach(input.frames.frames, (frame) =>
    Effect.gen(function* keepOne() {
      const named = {target: frame.target, design: frame.design, box: frame.box}
      if (frame.inDesign.states === 'nothing')
        return {
          ...named,
          grew: {grew: 'nothing', reason: NO_CROP_GREW} satisfies Grew,
          pictures: {pictured: 'unread', reason: frame.inDesign.reason} satisfies Pictured,
        }
      const grown = grownToHold({
        cut: {inPage: frame.inPage, inDesign: frame.inDesign.box},
        outside: frame.inDesign.outside,
        within: {page: input.pictures.page, design: input.pictures.design},
        scales: input.scales,
      })
      const page = createRaster(input.pictures.page).crop(grown.inPage)
      const design = createRaster(input.pictures.design).crop(grown.inDesign)
      if (page.width === NOTHING || design.width === NOTHING || page.height === NOTHING || design.height === NOTHING)
        return {
          ...named,
          grew: {grew: 'nothing', reason: NO_CROP_GREW} satisfies Grew,
          pictures: {pictured: 'unread', reason: UNCROPPED} satisfies Pictured,
        }
      const names = pictureNames(input, frame.design.key)
      const held = yield* Effect.result(
        Effect.all({
          page: input.store.keep({bytes: page.png(), width: page.width, height: page.height, name: names(PAGE_ROLE)}),
          design: input.store.keep({
            bytes: design.png(),
            width: design.width,
            height: design.height,
            name: names(DESIGN_ROLE),
          }),
        }),
      )
      if (Result.isFailure(held)) {
        yield* Log.warn(
          'design cut the two sides of a pair apart and could not keep them, so the finding there carries no picture',
          {...input.at, node: frame.design.key, page: frame.target.key, cause: held.failure.message},
        )
        return {
          ...named,
          grew: {grew: 'nothing', reason: NO_CROP_GREW} satisfies Grew,
          pictures: {pictured: 'unread', reason: held.failure.message} satisfies Pictured,
        }
      }
      yield* keptOnly({
        store: input.store,
        at: input.at,
        region: input.region,
        revision: input.revision,
        picturedNode: frame.design.key,
        roles: BOTH_SIDES,
      })
      return {
        ...named,
        grew: grown.grew,
        pictures: {
          pictured: 'sides',
          page: held.success.page.digest,
          design: held.success.design.digest,
          reason: input.reason,
        } satisfies Pictured,
      }
    }),
  )

const perLevel = (differences: readonly LookedDifference[]): readonly string[] => {
  const counted = new Map<LookLevel, number>()
  for (const one of differences) counted.set(one.level, (counted.get(one.level) ?? NOTHING) + ONE)
  return [...counted].map(([level, count]) => `${level}:${String(count)}`)
}

type Said = {readonly route: string; readonly design: string; readonly region: string}

const said = (looked: Looked, at: Said): Effect.Effect<Looked> =>
  Effect.as(
    Log.info('design compared the region under check with the design it was built from, pixel for pixel', {
      route: at.route,
      design: at.design,
      region: at.region,
      pageShot: looked.page,
      designShot: looked.design,
      compared: looked.compared,
      differences: perLevel(looked.differences),
      pairs: looked.pairs.map(
        (one) =>
          `${one.target.key} against ${one.design.key}: ${String(one.differing)} of ${String(one.pixels)}, text left out ${one.excluded === null ? 'unread' : String(one.excluded)}`,
      ),
      unattributed: looked.unattributed.length,
      unread: looked.unread.map((one) => `${one.level}: ${one.reason}`),
    }),
    looked,
  )

export const readPixels = Effect.fn('design.pixels')(function* (input: {
  readonly session: CallerSession
  readonly page: PageRef
  readonly design: DesignRef
  readonly region: Region
  readonly statedWidth: number | null
  readonly revision: Revision | null
  readonly target: Ref | null
  readonly dom: Tree<DomNode> | null
  readonly laidOutAt: number | null
  readonly put: PutAtTheWidth
  readonly fom: Tree<FomNode> | null
  readonly pairs: readonly Edge[]
  readonly tolerances: Tolerances
  readonly deadline: Deadline
}) {
  const {dom, laidOutAt, region, revision, statedWidth, target} = input
  const at = {route: input.page.route, design: input.design.file, region: region.key}
  if (target === null || revision === null) return yield* said(nothingLooked({reason: UNPAIRED, at: region}), at)
  if (dom === null || laidOutAt === null) return yield* said(nothingLooked({reason: UNMIRRORED, at: region}), at)
  const node = dom.byKey[target.key]
  if (node === undefined) return yield* said(nothingLooked({reason: UNRENDERED, at: target}), at)
  if (statedWidth === null || statedWidth <= NOTHING)
    return yield* said(nothingLooked({reason: UNSTATED, at: region}), at)
  const exportBox = readPictureBox({fom: input.fom, region: region.key})
  if ('refused' in exportBox) return yield* said(nothingLooked({reason: exportBox.refused, at: region}), at)
  yield* sayWhichBoxThePictureCovers({at, exportBox, statedWidth})
  const store = yield* ImageStore
  const both = yield* takeBothPictures({
    session: input.session,
    page: input.page,
    design: input.design,
    region,
    key: target.key,
    statedWidth,
    exportBox,
    deadline: input.deadline,
  })
  if ('refused' in both) return yield* said(nothingLooked({reason: both.refused, at: target}), at)
  const {designScale, page} = both
  const shot = both.design
  const pageScale = page.width / node.box.w
  if (!atOneScale(pageScale, page.scale))
    yield* Log.info(
      'design took a picture of the page region at another scale than the design source it came through states, and the picture itself is what the boxes are scaled by',
      {
        ...at,
        node: target.key,
        cause: sayTheDesignSourceStatesAnotherScale({picture: page, stated: page.scale, read: pageScale}),
      },
    )
  const uncomparable = whyTheTwoPicturesAreOfTwoThings({
    laidOut: laidOutAt,
    stated: statedWidth,
    put: input.put,
    page,
    design: shot,
    pageScale,
    designScale,
  })
  const shownAt = uncomparable === null ? designScale : pageScale
  if (!atOneScale(page.width, node.box.w * shownAt))
    return yield* said(
      nothingLooked({
        reason: sayUnframed({picture: page.width, box: node.box.w * shownAt, scale: shownAt}),
        at: target,
      }),
      at,
    )
  const decoded = yield* Effect.result(
    Effect.all({
      page: decodeImage({bytes: page.bytes, file: `the page region at ${target.key}`}),
      design: decodeImage({bytes: shot.bytes, file: `the design node ${region.key}`}),
    }),
  )
  if (Result.isFailure(decoded)) return yield* said(nothingLooked({reason: decoded.failure.message, at: target}), at)
  const sideFrames = readSideFrames({
    paired: readPairedFrames({pairs: input.pairs, dom}),
    origin: {x: node.box.x, y: node.box.y},
    pageScale,
    fom: input.fom,
    region: region.key,
    designScale,
  })
  if (uncomparable !== null)
    return yield* said(
      yield* cutApart({
        store,
        at,
        region,
        revision,
        target,
        taken: {page, design: shot},
        pictures: decoded.success,
        frames: sideFrames,
        reason: uncomparable,
        scales: {page: pageScale, design: designScale},
      }),
      at,
    )
  return yield* said(
    yield* comparedLooked({
      store,
      at,
      region,
      revision,
      target,
      origin: {x: node.box.x, y: node.box.y},
      taken: {page, design: shot},
      pictures: decoded.success,
      frames: sideFrames,
      dom,
      fom: input.fom,
      pageScale,
      designScale,
      tolerances: input.tolerances,
    }),
    at,
  )
})
