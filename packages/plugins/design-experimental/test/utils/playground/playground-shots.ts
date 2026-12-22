import {Effect} from 'effect'
import {unreadable} from '../../../src/measure/reading.js'
import {readPngSize} from '../../../src/model/shot.js'
import type {PageShots} from '../../../src/services/page-shots.js'
import {loadPlaygroundShot, playgroundPairOfPage} from './playground-pair.js'

const NO_PAIR = 'no recorded playground pair names this page, so no recording holds a picture of it'

const NOT_A_PNG = 'the recording of this page is not a PNG'

const NO_WIDTHS: readonly number[] = []

const sayAnotherNode = (input: {readonly asked: string; readonly pictured: string}): string =>
  `the recording of this page pictures the node ${input.pictured}, which is the node the run it was taken in captured, and this check asks for ${input.asked}, so the recording pictures nothing this check can crop at`

const readDetail = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

export const playgroundShots = (): PageShots => ({
  read: (input) =>
    Effect.gen(function* takeRecorded() {
      const pair = playgroundPairOfPage(input.page, NO_WIDTHS)
      if (pair === null) return yield* Effect.fail(unreadable(input.page, NO_PAIR))
      const taken = yield* Effect.tryPromise({
        try: () => loadPlaygroundShot(pair),
        catch: (cause) => unreadable(input.page, readDetail(cause)),
      })
      if (taken.key !== input.key)
        return yield* Effect.fail(unreadable(input.page, sayAnotherNode({asked: input.key, pictured: taken.key})))
      const size = readPngSize(taken.bytes)
      if (size === null) return yield* Effect.fail(unreadable(input.page, NOT_A_PNG))
      return {
        bytes: taken.bytes,
        width: size.width,
        height: size.height,
        scale: taken.scale,
        devicePixelRatio: null,
      }
    }),
})
