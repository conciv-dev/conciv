import {Effect, Layer, Option} from 'effect'
import {designErrors} from '../../../src/errors/errors.js'
import type {Unserved} from '../../../src/model/tree.js'
import {Measurer, type Reading} from '../../../src/services/measurer.js'
import type {PageRef} from '../../../src/tools/schemas.js'
import {CORPUS_PAGES, loadPageSides} from './corpus.js'

const NOTHING_UNSERVED = 0

const NO_PROBES = 0

const ONE_RECORDING = 1

const RECORDED = 'the corpus holds one recording of this page, taken at the width it was captured at'

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

export const readCorpusPage = (page: PageRef): string | null => {
  const route = page.route.replace(/^\/+/, '')
  return CORPUS_PAGES.some((entry) => entry.page === route) ? route : null
}

export const corpusMeasurer: Measurer = {
  read: (input) =>
    Effect.gen(function* () {
      const page = readCorpusPage(input.page)
      if (page === null) return yield* Effect.fail(designErrors.PAGE_GONE({page: input.page.route}))
      const read = yield* Effect.tryPromise({
        try: () => loadPageSides(page),
        catch: (cause) => designErrors.PAGE_GONE({page: `${input.page.route}: ${readDetail(cause)}`}),
      }).pipe(Effect.timeoutOption(input.deadline.ms))
      return Option.match(read, {
        onNone: (): Reading => ({value: [], complete: false, pending: [], unserved: [], probes: NO_PROBES}),
        onSome: (sides): Reading => {
          const recorded = Math.round(sides.dom.root.box.w)
          const unserved: readonly Unserved[] = input.widths
            .filter((width) => width !== recorded)
            .map((width) => ({width, instead: recorded, reason: RECORDED}))
          return {
            value: [
              {
                width: recorded,
                interval: {from: recorded, to: recorded, fromEdge: 'range', toEdge: 'range'},
                dom: sides.dom,
                cssom: sides.styles,
                stamps: [],
              },
            ],
            complete: unserved.length === NOTHING_UNSERVED,
            pending: [],
            unserved,
            probes: ONE_RECORDING,
          }
        },
      })
    }),
}

export const corpusMeasurerLayer = Layer.succeed(Measurer)(corpusMeasurer)
