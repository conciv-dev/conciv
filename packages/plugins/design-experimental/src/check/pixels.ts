import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Result} from 'effect'
import type {Edge} from '../model/edge.js'
import type {DomNode, Tolerances} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Deadline, Tree} from '../model/tree.js'
import {comparePixels} from '../raster/compare.js'
import {decodeImage} from '../raster/decode.js'
import {CHANNELS, writePng, type Pixels} from '../raster/raster.js'
import {DesignSource} from '../services/design-source.js'
import {ImageStore} from '../services/images.js'
import {PageShots} from '../services/page-shots.js'
import type {CallerSession} from '../services/session.js'
import type {Revision} from '../model/mapping.js'
import type {AssetRole as LookRole} from '../model/row.js'
import type {DesignRef, Looked, LookedDifference, LookedUnread, LookLevel, PageRef, Region} from '../tools/schemas.js'
import {readImageLevels, readPairedFrames, type Look} from './image-levels.js'
import type {Bitmap, Compare, Mask} from './renders.js'

const SHOT: LookLevel = 'shot'

const SHOT_SCALE = 1

const NOTHING = 0

const ONE = 1

const ALPHA = 3

const PAGE_DOOR = 'the page'

const UNPAIRED = 'the region under check is not paired to a node this page renders'

const KEPT_NOTHING = 'the comparison was made and neither picture could be kept for it'

const UNRENDERED = 'the page no longer renders the node the region is paired to'

const EMPTY_MASK: Mask = {width: NOTHING, height: NOTHING, differs: new Uint8Array(NOTHING)}

const PAGE_ROLE: LookRole = 'page'

const DESIGN_ROLE: LookRole = 'design'

const DIFFERENCE_ROLE: LookRole = 'difference'

const differingPixels = (input: {
  readonly page: Bitmap
  readonly design: Bitmap
  readonly deltaE2000: number
}): Pixels | null => comparePixels(input)?.mask ?? null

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

const nothingLooked = (input: {readonly reason: string; readonly at: Ref | null}): Looked => ({
  page: null,
  design: null,
  differences: [],
  unattributed: [],
  unread: [{level: SHOT, at: input.at, reason: input.reason}],
})

const perLevel = (differences: readonly LookedDifference[]): readonly string[] => {
  const counted = new Map<LookLevel, number>()
  for (const one of differences) counted.set(one.level, (counted.get(one.level) ?? NOTHING) + ONE)
  return [...counted].map(([level, count]) => `${level}:${String(count)}`)
}

const said = (
  looked: Looked,
  at: {readonly route: string; readonly design: string; readonly region: string},
): Effect.Effect<Looked> =>
  Effect.as(
    Log.info('design compared the region under check with the design it was built from, pixel for pixel', {
      route: at.route,
      design: at.design,
      region: at.region,
      pageShot: looked.page,
      designShot: looked.design,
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
  readonly revision: Revision | null
  readonly target: Ref | null
  readonly dom: Tree<DomNode> | null
  readonly pairs: readonly Edge[]
  readonly tolerances: Tolerances
  readonly deadline: Deadline
}) {
  const {dom, region, revision, target} = input
  const at = {route: input.page.route, design: input.design.file, region: region.key}
  if (target === null || dom === null || revision === null)
    return yield* said(nothingLooked({reason: UNPAIRED, at: region}), at)
  const node = dom.byKey[target.key]
  if (node === undefined) return yield* said(nothingLooked({reason: UNRENDERED, at: target}), at)
  const shots = yield* PageShots
  const source = yield* DesignSource
  const kept = yield* ImageStore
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
  const exported = yield* source.shoot({
    ref: {file: input.design.file, node: region.key},
    scale: SHOT_SCALE,
    deadline: input.deadline,
  })
  if ('unreached' in exported)
    return yield* said(
      nothingLooked({reason: `${exported.unreached.door}: ${exported.unreached.reason}`, at: target}),
      at,
    )
  const page = taken.success
  const {shot} = exported
  const decoded = yield* Effect.result(
    Effect.all({
      page: decodeImage({bytes: page.bytes, file: `the page region at ${target.key}`}),
      design: decodeImage({bytes: shot.bytes, file: `the design node ${region.key}`}),
    }),
  )
  if (Result.isFailure(decoded)) return yield* said(nothingLooked({reason: decoded.failure.message, at: target}), at)
  const difference = differingPixels({
    page: decoded.success.page,
    design: decoded.success.design,
    deltaE2000: input.tolerances.color.provisionalTextAndEdgeDeltaE2000,
  })
  const names = (role: LookRole) => ({of: 'run', role, run: revision, region: region.key}) as const
  const held = yield* Effect.result(
    Effect.all({
      page: kept.keep({bytes: page.bytes, width: page.width, height: page.height, name: names(PAGE_ROLE)}),
      design: kept.keep({bytes: shot.bytes, width: shot.width, height: shot.height, name: names(DESIGN_ROLE)}),
      difference:
        difference === null
          ? Effect.succeed(null)
          : kept.keep({
              bytes: writePng(difference),
              width: difference.width,
              height: difference.height,
              name: names(DIFFERENCE_ROLE),
            }),
    }),
  )
  if (Result.isFailure(held))
    yield* Log.warn('design compared the two pictures and could not keep them, so the answer names no digest', {
      ...at,
      cause: held.failure.message,
    })
  const digests = Result.isFailure(held) ? null : held.success
  const unkept: readonly LookedUnread[] = Result.isFailure(held)
    ? [{level: SHOT, at: target, reason: `${KEPT_NOTHING}: ${held.failure.message}`}]
    : []
  const swept = yield* Effect.result(kept.sweep({plan: false}))
  if (Result.isFailure(swept))
    yield* Log.warn('design could not sweep its assets after the check wrote two more, the check answers anyway', {
      ...at,
      cause: swept.failure.message,
    })
  const look: Look = {
    level: SHOT,
    at: target,
    origin: {x: node.box.x, y: node.box.y},
    frames: readPairedFrames({pairs: input.pairs, dom}),
    taken: {
      took: 'rendered',
      page: {bitmap: decoded.success.page, scale: SHOT_SCALE},
      design: {bitmap: decoded.success.design, scale: SHOT_SCALE},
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
      differences: looking.differences.filter((one) => one.target !== null).map((one) => ({...one})),
      unattributed: looking.differences.filter((one) => one.target === null).map((one) => ({...one})),
      unread: [...looking.unread.map((one) => ({...one})), ...unkept],
    },
    at,
  )
})
