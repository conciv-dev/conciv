import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Result} from 'effect'
import type {Edge} from '../model/edge.js'
import type {DomNode, Tolerances} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Shot} from '../model/shot.js'
import type {Deadline, Tree} from '../model/tree.js'
import {comparePixels, type Difference} from '../raster/compare.js'
import {decodeImage} from '../raster/decode.js'
import {CHANNELS, writePng} from '../raster/raster.js'
import {DesignSource} from '../services/design-source.js'
import {ImageStore} from '../services/images.js'
import type {ImageRef} from '../store/images.js'
import {PageShots} from '../services/page-shots.js'
import type {CallerSession} from '../services/session.js'
import type {Revision} from '../model/mapping.js'
import type {AssetRole as LookRole} from '../model/row.js'
import type {DesignRef, Looked, LookedDifference, LookedUnread, LookLevel, PageRef, Region} from '../tools/schemas.js'
import {readImageLevels, readPairedFrames, type Look} from './image-levels.js'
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

const KEPT_NOTHING = 'the comparison was made and neither picture could be kept for it'

const UNRENDERED = 'the page no longer renders the node the region is paired to'

const UNSTATED =
  'the design region states no width, so the scale of the picture exported for it cannot be established and the two pictures cannot be compared'

const EMPTY_MASK: Mask = {width: NOTHING, height: NOTHING, differs: new Uint8Array(NOTHING)}

const NOTHING_UNKEPT: readonly LookedUnread[] = []

const PAGE_ROLE: LookRole = 'page'

const DESIGN_ROLE: LookRole = 'design'

const DIFFERENCE_ROLE: LookRole = 'difference'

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

type Kept = {
  readonly digests: {readonly page: ImageRef; readonly design: ImageRef} | null
  readonly unkept: readonly LookedUnread[]
}

const keepPictures = (input: {
  readonly store: ImageStore
  readonly at: Said
  readonly target: Ref
  readonly region: Region
  readonly revision: Revision
  readonly page: Shot
  readonly design: Shot
  readonly difference: Difference | null
}): Effect.Effect<Kept> =>
  Effect.gen(function* keepThem() {
    const {design, difference, page, store} = input
    const names = (role: LookRole) => ({of: 'run', role, run: input.revision, region: input.region.key}) as const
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
    if (Result.isFailure(held))
      return {
        digests: null,
        unkept: [{level: SHOT, at: input.target, reason: `${KEPT_NOTHING}: ${held.failure.message}`}],
      }
    return {digests: held.success, unkept: NOTHING_UNKEPT}
  })

const nothingLooked = (input: {readonly reason: string; readonly at: Ref | null}): Looked => ({
  page: null,
  design: null,
  compared: null,
  differences: [],
  unattributed: [],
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
  if (target === null || dom === null || revision === null)
    return yield* said(nothingLooked({reason: UNPAIRED, at: region}), at)
  const node = dom.byKey[target.key]
  if (node === undefined) return yield* said(nothingLooked({reason: UNRENDERED, at: target}), at)
  if (statedWidth === null || statedWidth <= NOTHING)
    return yield* said(nothingLooked({reason: UNSTATED, at: region}), at)
  const shots = yield* PageShots
  const source = yield* DesignSource
  const store = yield* ImageStore
  const taken = yield* Effect.result(
    shots.read({
      session: input.session,
      page: input.page,
      key: target.key,
      scale: SHOT_SCALE,
      deadline: input.deadline,
    }),
  )
  if (Result.isFailure(taken))
    return yield* said(nothingLooked({reason: `${PAGE_DOOR}: ${taken.failure.message}`, at: target}), at)
  const page = taken.success
  const pageScale = page.scale
  const exported = yield* source.shoot({
    ref: {file: input.design.file, node: region.key},
    scale: pageScale,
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
  if (!atOneScale(pageScale, designScale))
    return yield* said(
      nothingLooked({reason: sayScales({page, design: shot, statedWidth, pageScale, designScale}), at: target}),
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
  const kept = yield* keepPictures({
    store,
    at,
    target,
    region,
    revision,
    page,
    design: shot,
    difference,
  })
  const {digests, unkept} = kept
  const look: Look = {
    level: SHOT,
    at: target,
    origin: {x: node.box.x, y: node.box.y},
    frames: readPairedFrames({pairs: input.pairs, dom}),
    taken: {
      took: 'rendered',
      page: {bitmap: decoded.success.page, scale: pageScale},
      design: {bitmap: decoded.success.design, scale: pageScale},
    },
  }
  const looking = readImageLevels({
    looks: [look],
    compare: maskedBy(input.tolerances.color.provisionalTextAndEdgeDeltaE2000),
    tolerances: input.tolerances,
  })
  return yield* said(
    {
      page: digests?.page.digest ?? null,
      design: digests?.design.digest ?? null,
      compared: difference === null ? null : {region: difference.region, outside: difference.outside},
      differences: looking.differences.filter((one) => one.target !== null).map((one) => ({...one})),
      unattributed: looking.differences.filter((one) => one.target === null).map((one) => ({...one})),
      unread: [...looking.unread.map((one) => ({...one})), ...unkept],
    },
    at,
  )
})
