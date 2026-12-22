import {Effect, Layer} from 'effect'
import {designErrors} from '../../../src/errors/errors.js'
import {browserMeasurer, type MeasureDoor} from '../../../src/measure/browser-measurer.js'
import type {Measurement} from '../../../src/page/measurement.js'
import {statedIntervals} from '../../../src/page/reply.js'
import {MEASURE_REPLY_CEILING} from '../../../src/pairing/tolerances.js'
import {Measurer} from '../../../src/services/measurer.js'
import type {PageRef} from '../../../src/tools/schemas.js'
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

const corpusDoor = (page: string): MeasureDoor => ({
  byId: (tabId) =>
    Effect.succeed({id: tabId, url: `https://corpus.test/${page}`, title: page, focused: true, visible: true}),
  operate: (input) =>
    Effect.tryPromise({
      try: () => recordedReply(page, input.input.widths),
      catch: (cause) => ({message: readDetail(cause)}),
    }),
})

export const corpusMeasurer: Measurer = {
  read: (input) => {
    const page = readCorpusPage(input.page)
    return page === null
      ? Effect.fail(designErrors.PAGE_GONE({page: input.page.route}))
      : browserMeasurer(corpusDoor(page)).read(input)
  },
}

export const corpusMeasurerLayer = Layer.succeed(Measurer)(corpusMeasurer)
