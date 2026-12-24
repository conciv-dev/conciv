import {Effect, Layer} from 'effect'
import {browserMeasurer, type MeasureDoor} from '../../../src/measure/browser-measurer.js'
import {nothingRead, sayUnserved} from '../../../src/measure/reading.js'
import type {Measurement} from '../../../src/page/measurement.js'
import {statedIntervals} from '../../../src/page/reply.js'
import {MEASURE_REPLY_CEILING} from '../../../src/pairing/tolerances.js'
import {Measurer} from '../../../src/services/measurer.js'
import type {PageRef} from '../../../src/tools/schemas.js'
import {livePairOfPage, loadLiveMeasurement} from '../live/live-pair.js'
import {loadPlaygroundMeasurement, playgroundPairOfPage} from '../playground/playground-pair.js'
import {CORPUS_PAGES, loadPageSides} from './corpus.js'

const ONE_RECORDING = 1

const RECORDED = 'the corpus holds one recording of this page, taken at the width it was captured at'

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

export const CORPUS_TAB = 'tab_1b5c3d4e-0000-4000-8000-00000000c0a9'

const readCorpusPage = (page: PageRef): string | null => {
  const route = page.route.replace(/^\/+/, '')
  return CORPUS_PAGES.some((entry) => entry.page === route) ? route : null
}

const recordedReply = async (page: string, widths: readonly number[]): Promise<Measurement> => {
  const sides = await loadPageSides(page)
  const recorded = Math.round(sides.dom.root.box.w)
  const sent = statedIntervals({
    readings: [
      {
        width: recorded,
        interval: {from: recorded, to: recorded, fromEdge: 'range', toEdge: 'range'},
        taken: {how: 'live'},
        dom: sides.dom.root,
        cssom: Object.values(sides.styles.byKey),
        stamps: [],
      },
    ],
    budget: MEASURE_REPLY_CEILING.bytes,
    instead: recorded,
  })
  return {
    measured: sent.stated,
    unserved: widths
      .filter((width) => width !== recorded)
      .map((width) => ({width, instead: recorded, reason: RECORDED})),
    probes: ONE_RECORDING,
  }
}

const recordedDoor = (page: string, reply: (widths: readonly number[]) => Promise<Measurement>): MeasureDoor => ({
  byId: (tabId) =>
    Effect.succeed({id: tabId, url: `https://corpus.test/${page}`, title: page, focused: true, visible: true}),
  operate: (input) =>
    Effect.tryPromise({
      try: () => reply(input.input.widths),
      catch: (cause) => ({message: readDetail(cause)}),
    }),
})

const NO_WIDTH_INSTEAD = null

const UNRECORDED_ROUTE =
  'nothing recorded a reading of this route, so there is no page half of a pair here to settle against'

export const corpusMeasurer: Measurer = {
  read: (input) => {
    const page = readCorpusPage(input.page)
    if (page !== null) return browserMeasurer(recordedDoor(page, (widths) => recordedReply(page, widths))).read(input)
    const played = playgroundPairOfPage(input.page, input.widths)
    if (played !== null)
      return browserMeasurer(recordedDoor(played.route, () => loadPlaygroundMeasurement(played))).read(input)
    const pair = livePairOfPage(input.page)
    if (pair !== null)
      return browserMeasurer(recordedDoor(pair.route, (widths) => loadLiveMeasurement(pair, widths))).read(input)
    const nothing = nothingRead({widths: input.widths, instead: NO_WIDTH_INSTEAD, reason: UNRECORDED_ROUTE})
    return Effect.as(sayUnserved({route: input.page.route, unserved: nothing.unserved}), nothing)
  },
}

export const corpusMeasurerLayer = Layer.succeed(Measurer)(corpusMeasurer)
