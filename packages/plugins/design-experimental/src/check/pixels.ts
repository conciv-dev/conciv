import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Result} from 'effect'
import type {Edge} from '../model/edge.js'
import type {DomNode, Tolerances} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Shot} from '../model/shot.js'
import type {Deadline, Tree} from '../model/tree.js'
import {comparePixels, type Difference} from '../raster/compare.js'
import {decodeImage} from '../raster/decode.js'
import {CHANNELS, createRaster, writePng, type Pixels} from '../raster/raster.js'
import {DesignSource} from '../services/design-source.js'
import {ImageStore} from '../services/images.js'
import type {ImageRef} from '../store/images.js'
import {PageShots} from '../services/page-shots.js'
import type {CallerSession} from '../services/session.js'
import type {Revision} from '../model/mapping.js'
import type {AssetRole as LookRole} from '../model/row.js'
import type {DesignRef, Looked, LookedDifference, LookLevel, PageRef, Pictured, Region} from '../tools/schemas.js'
import {readImageLevels, readPairedFrames, type Look, type PairReading} from './image-levels.js'
import type {Compare, Mask} from './renders.js'

const SHOT: LookLevel = 'shot'

const SHOT_SCALE = 1

const AT_ONE_SCALE = 0.01

const THOUSANDTHS = 1000

const NOTHING = 0

const ONE = 1

const ALPHA = 3

const PAGE_DOOR = 'the page'

const UNPAIRED = 'the region under check is not paired to a node this page renders'

const UNRENDERED = 'the page no longer renders the node the region is paired to'

const UNMIRRORED =
  'the page answered with readings taken in a mirror of it at other widths and none of the page itself, so no reading names the boxes the pixels of a picture of this page fall in'

const UNSTATED =
  'the design region states no width, so the scale of the picture exported for it cannot be established and the two pictures cannot be compared'

const EMPTY_MASK: Mask = {width: NOTHING, height: NOTHING, differs: new Uint8Array(NOTHING)}

const PAGE_ROLE: LookRole = 'page'

const DESIGN_ROLE: LookRole = 'design'

const DIFFERENCE_ROLE: LookRole = 'difference'

const UNCROPPED =
  'the box the pair was read at falls outside the pictures the comparison covered, so nothing was cropped'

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

const atOneScale = (page: number, design: number): boolean =>
  Math.abs(page - design) <= Math.max(page, design) * AT_ONE_SCALE

const sayScales = (input: {
  readonly page: Shot
  readonly design: Shot
  readonly statedWidth: number
  readonly pageScale: number
  readonly designScale: number
}): string =>
  `the page region is ${String(input.page.width)} by ${String(input.page.height)} pixels taken at ${roughly(input.pageScale)}x, and the design picture is ${String(input.design.width)} by ${String(input.design.height)} pixels of a frame that states ${String(input.statedWidth)} wide, which is ${roughly(input.designScale)}x; pixel n of one picture is not pixel n of the other, so the two were not compared`

const sayUnframed = (input: {readonly picture: number; readonly box: number; readonly scale: number}): string =>
  `the picture of the page region is ${String(input.picture)} pixels wide while the reading the boxes come from makes it ${String(Math.round(input.box))} at the ${roughly(input.scale)}x the design was exported at, so those boxes name no part of this picture and nothing was cropped at them`

type Digests = {readonly page: ImageRef; readonly design: ImageRef}

const keepPictures = (input: {
  readonly store: ImageStore
  readonly at: Said
  readonly region: Region
  readonly revision: Revision
  readonly page: Shot
  readonly design: Shot
  readonly difference: Difference | null
}): Effect.Effect<Digests | null> =>
  Effect.gen(function* keepThem() {
    const {design, difference, page, store} = input
    const names = (role: LookRole) =>
      ({of: 'run', role, run: input.revision, region: input.region.key, picturedNode: null}) as const
    const held = yield* Effect.result(
      Effect.all({
        page: store.keep({bytes: page.bytes, width: page.width, height: page.height, name: names(PAGE_ROLE)}),
        design: store.keep({bytes: design.bytes, width: design.width, height: design.height, name: names(DESIGN_ROLE)}),
        difference:
          difference === null
            ? Effect.succeed(null)
            : store.keep({
                bytes: writePng(difference.mask),
                width: difference.mask.width,
                height: difference.mask.height,
                name: names(DIFFERENCE_ROLE),
              }),
      }),
    )
    if (Result.isFailure(held))
      yield* Log.warn('design compared the two pictures and could not keep them, so the answer names no digest', {
        ...input.at,
        cause: held.failure.message,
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

const keepCrops = (input: {
  readonly store: ImageStore
  readonly at: Said
  readonly region: Region
  readonly revision: Revision
  readonly pictures: Pictures
  readonly reading: PairReading
}): Effect.Effect<Pictured> =>
  Effect.gen(function* cropThem() {
    const {pictures, reading, store} = input
    const cut = (from: Pixels) => createRaster(from).crop(reading.inPicture)
    const page = cut(pictures.page)
    if (page.width === NOTHING || page.height === NOTHING) return {pictured: 'unread', reason: UNCROPPED}
    const design = cut(pictures.design)
    const difference = cut(pictures.difference)
    const names = (role: LookRole) =>
      ({
        of: 'run',
        role,
        run: input.revision,
        region: input.region.key,
        picturedNode: reading.target.key,
      }) as const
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
        {...input.at, node: reading.target.key, cause: held.failure.message},
      )
      return {pictured: 'unread', reason: held.failure.message}
    }
    return {
      pictured: 'crops',
      page: held.success.page.digest,
      design: held.success.design.digest,
      difference: held.success.difference.digest,
      alike: held.success.page.digest === held.success.design.digest,
    }
  })

const nothingLooked = (input: {readonly reason: string; readonly at: Ref | null}): Looked => ({
  page: null,
  design: null,
  compared: null,
  differences: [],
  unattributed: [],
  pairs: [],
  unread: [{level: SHOT, at: input.at, reason: input.reason}],
})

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
        (one) => `${one.target.key} against ${one.design.key}: ${String(one.differing)} of ${String(one.pixels)}`,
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
  readonly pairs: readonly Edge[]
  readonly tolerances: Tolerances
  readonly deadline: Deadline
}) {
  const {dom, region, revision, statedWidth, target} = input
  const at = {route: input.page.route, design: input.design.file, region: region.key}
  if (target === null || revision === null) return yield* said(nothingLooked({reason: UNPAIRED, at: region}), at)
  if (dom === null) return yield* said(nothingLooked({reason: UNMIRRORED, at: region}), at)
  const node = dom.byKey[target.key]
  if (node === undefined) return yield* said(nothingLooked({reason: UNRENDERED, at: target}), at)
  if (statedWidth === null || statedWidth <= NOTHING)
    return yield* said(nothingLooked({reason: UNSTATED, at: region}), at)
  const shots = yield* PageShots
  const source = yield* DesignSource
  const store = yield* ImageStore
  const exported = yield* source.shoot({
    ref: {file: input.design.file, node: region.key},
    scale: SHOT_SCALE,
    statedWidth,
    deadline: input.deadline,
  })
  if ('unreached' in exported)
    return yield* said(
      nothingLooked({reason: `${exported.unreached.door}: ${exported.unreached.reason}`, at: target}),
      at,
    )
  const {shot} = exported
  const designScale = shot.width / statedWidth
  const taken = yield* Effect.result(
    shots.read({
      session: input.session,
      page: input.page,
      key: target.key,
      scale: designScale,
      deadline: input.deadline,
    }),
  )
  if (Result.isFailure(taken))
    return yield* said(nothingLooked({reason: `${PAGE_DOOR}: ${taken.failure.message}`, at: target}), at)
  const page = taken.success
  const pageScale = page.scale
  if (!atOneScale(pageScale, designScale))
    return yield* said(
      nothingLooked({reason: sayScales({page, design: shot, statedWidth, pageScale, designScale}), at: target}),
      at,
    )
  const framed = node.box.w * designScale
  if (!atOneScale(page.width, framed))
    return yield* said(
      nothingLooked({reason: sayUnframed({picture: page.width, box: framed, scale: designScale}), at: target}),
      at,
    )
  const decoded = yield* Effect.result(
    Effect.all({
      page: decodeImage({bytes: page.bytes, file: `the page region at ${target.key}`}),
      design: decodeImage({bytes: shot.bytes, file: `the design node ${region.key}`}),
    }),
  )
  if (Result.isFailure(decoded)) return yield* said(nothingLooked({reason: decoded.failure.message, at: target}), at)
  const difference = comparePixels({
    page: decoded.success.page,
    design: decoded.success.design,
    deltaE2000: input.tolerances.color.provisionalTextAndEdgeDeltaE2000,
  })
  const digests = yield* keepPictures({
    store,
    at,
    region,
    revision,
    page,
    design: shot,
    difference,
  })
  const look: Look = {
    level: SHOT,
    at: target,
    origin: {x: node.box.x, y: node.box.y},
    frames: readPairedFrames({pairs: input.pairs, dom}),
    taken: {
      took: 'rendered',
      page: {bitmap: decoded.success.page, scale: designScale},
      design: {bitmap: decoded.success.design, scale: designScale},
    },
  }
  const looking = readImageLevels({
    looks: [look],
    compare: maskedBy(input.tolerances.color.provisionalTextAndEdgeDeltaE2000),
    tolerances: input.tolerances,
  })
  const cropped =
    difference === null
      ? []
      : yield* Effect.forEach(looking.readings, (reading) =>
          Effect.map(
            keepCrops({
              store,
              at,
              region,
              revision,
              pictures: {page: decoded.success.page, design: decoded.success.design, difference: difference.mask},
              reading,
            }),
            (pictures) => ({reading, pictures}),
          ),
        )
  return yield* said(
    {
      page: digests?.page.digest ?? null,
      design: digests?.design.digest ?? null,
      compared:
        difference === null
          ? null
          : {
              region: difference.region,
              outside: difference.outside,
              scale: designScale,
              differing: difference.differing,
            },
      differences: looking.differences.filter((one) => one.target !== null).map((one) => ({...one})),
      unattributed: looking.differences.filter((one) => one.target === null).map((one) => ({...one})),
      pairs: cropped.map(({reading, pictures}) => ({
        level: reading.level,
        target: reading.target,
        design: reading.design,
        box: reading.box,
        pixels: reading.pixels,
        differing: reading.differing,
        pictures,
      })),
      unread: looking.unread.map((one) => ({...one})),
    },
    at,
  )
})
