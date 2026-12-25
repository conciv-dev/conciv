import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Layer} from 'effect'
import {z} from 'zod'
import type {WidthRun} from '../page/intervals.js'
import {reclaimedReason} from '../store/readings.js'
import {MappingStore} from '../services/mapping-store.js'
import {Measurer, type Reading} from '../services/measurer.js'
import {nothingRead, readingOfSaid, sayUnserved} from './reading.js'

const RecordedPageOptionsSchema = z.looseObject({pageFromStore: z.boolean().optional()})

export const PAGE_FROM_STORE_OPTION = 'pageFromStore'

export const asksForRecordedPage = (options: unknown): boolean =>
  RecordedPageOptionsSchema.safeParse(options ?? {}).data?.pageFromStore === true

const UNRECORDED = 'no run in the store recorded a reading of this page, so there was nothing to settle from'

const OUTSIDE = 'the reading the store holds of this page establishes no interval that covers this width'

const NO_WIDTH_INSTEAD = null

const HEARD_FROM_THE_STORE = null

const covers = (interval: WidthRun, width: number): boolean => width >= interval.from && width <= interval.to

const recordedMeasurer = (store: MappingStore): Measurer => ({
  read: (input) =>
    Effect.gen(function* replay() {
      const recorded = yield* store.recorded({route: input.page.route})
      if (recorded === null) {
        const nothing = nothingRead({widths: input.widths, instead: NO_WIDTH_INSTEAD, reason: UNRECORDED})
        yield* sayUnserved({route: input.page.route, unserved: nothing.unserved})
        return nothing
      }
      if (recorded.state === 'reclaimed') {
        const nothing = nothingRead({
          widths: input.widths,
          instead: NO_WIDTH_INSTEAD,
          reason: reclaimedReason(recorded),
        })
        yield* sayUnserved({route: input.page.route, unserved: nothing.unserved})
        return nothing
      }
      const held = recorded.said.measured
      const [first] = held
      const outside = input.widths.filter((width) => !held.some((one) => covers(one.interval, width)))
      const grown = yield* readingOfSaid({
        page: input.page,
        said: {
          ...recorded.said,
          unserved: [
            ...recorded.said.unserved,
            ...outside.map((width) => ({
              width,
              instead: first === undefined ? NO_WIDTH_INSTEAD : first.width,
              reason: OUTSIDE,
            })),
          ],
        },
      })
      const reading: Reading = {...grown, said: HEARD_FROM_THE_STORE}
      yield* Log.info('design settled a page from the reading a run recorded instead of measuring the page again', {
        route: input.page.route,
        run: recorded.run,
        intervals: reading.value.length,
        widths: reading.value.map((one) => one.width),
        unserved: reading.unserved.length,
      })
      return reading
    }).pipe(Effect.withSpan('design.measure.recorded')),
})

export const recordedMeasurerLayer: Layer.Layer<Measurer, never, MappingStore> = Layer.effect(Measurer)(
  Effect.map(MappingStore, recordedMeasurer),
)
