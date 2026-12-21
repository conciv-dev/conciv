import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Layer} from 'effect'
import {FigmaApi, refName} from '../figma/figma-api.js'
import {DesignShots, type Exported} from '../services/design-shots.js'
import type {DesignRef} from '../tools/schemas.js'

export const FIGMA_REST_DOOR = 'the Figma REST API'

const LATE = 'it did not export the node inside the budget this call gave it'

const unreached = (input: {readonly ref: DesignRef; readonly scale: number}, reason: string) =>
  Effect.as(
    Log.warn('design could not export a design node as an image, the door it asked is stated unreached', {
      door: FIGMA_REST_DOOR,
      ref: refName(input.ref),
      scale: input.scale,
      reason,
    }),
    {unreached: {door: FIGMA_REST_DOOR, reason}} satisfies Exported,
  )

export const figmaDesignShots = (api: FigmaApi): DesignShots => ({
  export: (input) =>
    api.image(input.ref, input.scale).pipe(
      Effect.map((shot): Exported => ({shot})),
      Effect.catch((cause) => unreached(input, cause.message)),
      Effect.timeoutOrElse({duration: input.deadline.ms, orElse: () => unreached(input, LATE)}),
    ),
})

export const designShotsLayer: Layer.Layer<DesignShots, never, FigmaApi> = Layer.effect(DesignShots)(
  Effect.gen(function* () {
    return figmaDesignShots(yield* FigmaApi)
  }),
)
