import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Result} from 'effect'
import type {Measured, TakenFrom} from '../model/nodes.js'
import type {Deadline} from '../model/tree.js'
import {Measurer} from '../services/measurer.js'
import {PageWidths, type PageWidth} from '../services/page-widths.js'
import type {CallerSession} from '../services/session.js'
import type {PageRef, Region} from '../tools/schemas.js'

const SCREENS: readonly {readonly from: number; readonly height: number}[] = [
  {from: 0, height: 844},
  {from: 768, height: 900},
  {from: 1920, height: 1080},
]

const NOTHING = 0

const LIVE: TakenFrom = 'live'

const screenFor = (width: number): number =>
  SCREENS.findLast((screen) => screen.from <= width)?.height ?? SCREENS[NOTHING]?.height ?? width

const readingOfThePageItself = (readings: readonly Measured[]): Measured | null =>
  readings.find((one) => one.taken === LIVE) ?? null

const atTheWidthItStates = (input: {readonly region: number; readonly stated: number}): boolean =>
  Math.round(input.region) === Math.round(input.stated)

export type PutAtTheWidth =
  | {readonly put: 'stated'}
  | {readonly put: 'another'; readonly reason: string}
  | {readonly put: 'unasked'; readonly reason: string}

export type Picture = {
  readonly reading: Measured | null
  readonly put: PutAtTheWidth
}

const AT_THE_WIDTH: PutAtTheWidth = {put: 'stated'}

const NO_WIDTH_STATED: PutAtTheWidth = {
  put: 'unasked',
  reason: 'the design region states no width, so the page was never asked to be put at one',
}

const sayItCouldNotAsk = (input: {readonly stated: number; readonly cause: string}): PutAtTheWidth => ({
  put: 'another',
  reason: `design could not ask what width this page is shown at, so it could not put it at the ${String(input.stated)} the design states and pictured the page as it stands: ${input.cause}`,
})

const sayItCouldNotPut = (input: {readonly stated: number; readonly cause: string}): PutAtTheWidth => ({
  put: 'another',
  reason: `design could not put this page at the ${String(input.stated)} the design states, so it pictured the page as it stands: ${input.cause}`,
})

const sayItCouldNotReadItThere = (stated: number): PutAtTheWidth => ({
  put: 'another',
  reason: `design put this page at the ${String(stated)} the design states and could not read it there, so the boxes of this answer are of the reading taken before it was put there`,
})

export type Picturing = {
  readonly session: CallerSession
  readonly page: PageRef
  readonly region: Region
  readonly boundaries: readonly number[]
  readonly deadline: Deadline
}

const readAgainAt = (input: {
  readonly at: Picturing
  readonly width: number
}): Effect.Effect<Measured | null, never, Measurer> =>
  Effect.gen(function* readIt() {
    const measurer = yield* Measurer
    const again = yield* Effect.result(
      measurer.read({
        session: input.at.session,
        page: input.at.page,
        widths: [input.width],
        boundaries: input.at.boundaries,
        region: input.at.region,
        deadline: input.at.deadline,
      }),
    )
    if (Result.isFailure(again)) {
      yield* Log.warn('design put the page at the width the design states and could not read it there', {
        route: input.at.page.route,
        region: input.at.region.key,
        cause: again.failure.message,
      })
      return null
    }
    return readingOfThePageItself(again.success.value)
  })

export const picturedAtTheWidthTheDesignStates = <A, R>(input: {
  readonly at: Picturing
  readonly stated: number | null
  readonly live: Measured | null
  readonly take: (pictured: Picture) => Effect.Effect<A, never, R>
}): Effect.Effect<A, never, R | PageWidths | Measurer> =>
  Effect.gen(function* pictureIt() {
    const {at, live, stated} = input
    const region = live?.dom.root.box.w ?? null
    if (stated === null) return yield* input.take({reading: live, put: NO_WIDTH_STATED})
    if (region !== null && atTheWidthItStates({region, stated}))
      return yield* input.take({reading: live, put: AT_THE_WIDTH})
    const widths = yield* PageWidths
    const held = yield* Effect.result(widths.read({session: at.session, page: at.page}))
    if (Result.isFailure(held)) {
      yield* Log.info('design could not ask what width this page is shown at, so it pictured the page as it stands', {
        route: at.page.route,
        region: at.region.key,
        cause: held.failure.message,
      })
      return yield* input.take({reading: live, put: sayItCouldNotAsk({stated, cause: held.failure.message})})
    }
    const before: PageWidth = held.success
    const put = yield* Effect.result(
      widths.put({session: at.session, page: at.page, size: {width: stated, height: screenFor(stated)}}),
    )
    if (Result.isFailure(put)) {
      yield* Log.info('design could not put this page at the width the design states, so it pictured it as it stands', {
        route: at.page.route,
        region: at.region.key,
        cause: put.failure.message,
      })
      return yield* input.take({reading: live, put: sayItCouldNotPut({stated, cause: put.failure.message})})
    }
    return yield* Effect.ensuring(
      Effect.flatMap(readAgainAt({at, width: stated}), (pictured) =>
        input.take(
          pictured === null
            ? {reading: live, put: sayItCouldNotReadItThere(stated)}
            : {reading: pictured, put: AT_THE_WIDTH},
        ),
      ),
      Effect.ignore(widths.put({session: at.session, page: at.page, size: before})),
    )
  })
