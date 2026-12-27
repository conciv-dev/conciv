import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import {A_NODE_THE_RENDER_DID_NOT_PRODUCE, FigmaApi, refName} from '../figma/figma-api.js'
import type {DesignSource, Exported} from '../services/design-source.js'
import type {DesignRef} from '../tools/schemas.js'

export const FIGMA_REST_DESIGN_SOURCE = 'the Figma REST API'

const LATE = 'it did not export the node inside the budget this call gave it'

const UNPRODUCED =
  'the render came back for this node with no image at all and no complaint beside it, which is a node /v1/images produced nothing for rather than a call that failed, so there is no picture of it to compare and none is invented'

export type Shoot = DesignSource['shoot']

export const unreachedShot = (input: {
  readonly designSource: string
  readonly ref: DesignRef
  readonly scale: number
  readonly reason: string
}): Effect.Effect<Exported> =>
  Effect.as(
    Log.warn('design could not export a design node as an image, the design source it asked is stated unreached', {
      designSource: input.designSource,
      ref: refName(input.ref),
      scale: input.scale,
      reason: input.reason,
    }),
    {unreached: {designSource: input.designSource, reason: input.reason}} satisfies Exported,
  )

export const figmaShoot = (api: FigmaApi): Shoot => {
  const unreached = (input: {readonly ref: DesignRef; readonly scale: number}, reason: string) =>
    unreachedShot({designSource: FIGMA_REST_DESIGN_SOURCE, ref: input.ref, scale: input.scale, reason})
  return (input) =>
    api.image(input.ref, input.scale).pipe(
      Effect.flatMap((shot): Effect.Effect<Exported> =>
        shot === A_NODE_THE_RENDER_DID_NOT_PRODUCE ? unreached(input, UNPRODUCED) : Effect.succeed({shot}),
      ),
      Effect.catch((cause) => unreached(input, cause.message)),
      Effect.timeoutOrElse({duration: input.deadline.ms, orElse: () => unreached(input, LATE)}),
    )
}
