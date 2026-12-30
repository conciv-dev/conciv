import {Effect} from 'effect'
import type {DesignRef} from '../tools/schemas.js'
import type {DesignError} from '../errors/errors.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {ImageStore} from '../services/images.js'
import type {MappingStore} from '../services/mapping-store.js'
import {type NodePicture, OVERLAY_ROW_CEILING} from './overlay-rpc.js'
import {overlayPicture, type PictureChosen} from './overlay-picture-machine.js'

const PICTURE_TYPE = 'image/png'

const PNG = '.png'

const FINDINGS_UNREAD =
  'the revision holds more findings than this call carries, so a node the check scored and cut no picture of can read as one it never scored'

const sayUnreadable = (input: {readonly node: string; readonly why: string}): string =>
  `the store names a design picture of ${input.node} this revision and its bytes could not be read: ${input.why}`

const pictureName = (input: {readonly node: string; readonly revision: string}): string =>
  `${input.node.replaceAll(/[^\w.-]/g, '-')}-${input.revision}${PNG}`

const asksForFindings = (chosen: PictureChosen): boolean =>
  chosen.pictured === 'unchecked' || chosen.pictured === 'refused'

export const readPicture = (input: {
  readonly store: MappingStore
  readonly images: ImageStore
  readonly route: string
  readonly design: DesignRef
  readonly revision: string
  readonly node: string
}): Effect.Effect<NodePicture, DesignError> =>
  Effect.gen(function* () {
    const {design, images, node, revision, route, store} = input
    const target = {route, design}
    const asked = {...target, revision, limit: OVERLAY_ROW_CEILING}
    const frames = yield* store.readFrames(route)
    const held = yield* store.assetsWhere(asked)
    const paired = yield* store.edgesWhere(asked)
    const reported = yield* store.findingsWhere(asked)
    const region = design.node
    const chosen = overlayPicture({
      node,
      region,
      assets: held.results,
      edges: paired.results,
      findings: reported.results,
      frameWidth: frames.find((frame) => frame.design.node === region)?.width ?? null,
    })
    if (asksForFindings(chosen) && reported.total > reported.results.length)
      yield* Log.warn('the design overlay read which node the check cut no picture of from a capped page of findings', {
        action: 'design-picture',
        route,
        revision,
        node,
        findings: reported.results.length,
        total: reported.total,
        unread: FINDINGS_UNREAD,
      })
    const where = {node, revision, region}
    if (chosen.pictured === 'unpaired')
      return {...where, pictured: 'unpaired', reason: chosen.reason} satisfies NodePicture
    if (chosen.pictured === 'unchecked')
      return {...where, pictured: 'unchecked', reason: chosen.reason} satisfies NodePicture
    if (chosen.pictured === 'refused')
      return {...where, pictured: 'refused', reason: chosen.reason} satisfies NodePicture
    if (chosen.pictured === 'reclaimed')
      return {...where, pictured: 'reclaimed', reason: chosen.reason, at: chosen.at} satisfies NodePicture
    const read = yield* images.bytes(chosen.digest)
    if (read.state === 'unread') {
      yield* Log.warn('the design overlay holds a row for a design picture whose bytes it could not read', {
        action: 'design-picture',
        route,
        revision,
        node,
        pageKey: chosen.pageKey,
        digest: chosen.digest,
        cause: read.why,
      })
      if (read.reclaimed !== null)
        return {...where, pictured: 'reclaimed', at: read.reclaimed, reason: read.why} satisfies NodePicture
      return {...where, pictured: 'unreadable', reason: sayUnreadable({node, why: read.why})} satisfies NodePicture
    }
    return {
      ...where,
      pictured: 'held',
      pageKey: chosen.pageKey,
      picture: new File([Uint8Array.from(read.bytes)], pictureName({node, revision}), {type: PICTURE_TYPE}),
      width: chosen.width,
      height: chosen.height,
      bytes: read.bytes.length,
      at: chosen.at,
      scale: chosen.scale,
    } satisfies NodePicture
  }).pipe(Effect.withSpan('design.picture'))
