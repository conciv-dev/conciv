import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import {FigmaApi, refName} from '../figma/figma-api.js'
import type {DesignSource, Exported} from '../services/design-source.js'
import type {DesignRef} from '../tools/schemas.js'

export const FIGMA_REST_DOOR = 'the Figma REST API'

const LATE = 'it did not export the node inside the budget this call gave it'

export type Shoot = DesignSource['shoot']

export const unreachedShot = (input: {
  readonly door: string
  readonly ref: DesignRef
  readonly scale: number
  readonly reason: string
}): Effect.Effect<Exported> =>
  Effect.as(
    Log.warn('design could not export a design node as an image, the door it asked is stated unreached', {
      door: input.door,
      ref: refName(input.ref),
      scale: input.scale,
      reason: input.reason,
    }),
    {unreached: {door: input.door, reason: input.reason}} satisfies Exported,
  )

export const figmaShoot = (api: FigmaApi): Shoot => {
  const unreached = (input: {readonly ref: DesignRef; readonly scale: number}, reason: string) =>
    unreachedShot({door: FIGMA_REST_DOOR, ref: input.ref, scale: input.scale, reason})
  return (input) =>
    api.image(input.ref, input.scale).pipe(
      Effect.map((shot): Exported => ({shot})),
      Effect.catch((cause) => unreached(input, cause.message)),
      Effect.timeoutOrElse({duration: input.deadline.ms, orElse: () => unreached(input, LATE)}),
    )
}
