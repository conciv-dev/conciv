import {readFile} from 'node:fs/promises'
import {Effect} from 'effect'
import {designErrors, type DesignError} from '../../../src/errors/errors.js'
import {FigmaNodesDocumentSchema, type FigmaNodesDocument} from '../../../src/figma/figma-schema.js'
import {pickFrame, readFomTree} from '../../../src/figma/fom-reader.js'
import type {FomNode} from '../../../src/model/nodes.js'
import type {Tree} from '../../../src/model/tree.js'
import {MeasurementSchema, type Measurement} from '../../../src/page/measurement.js'
import type {DesignRef, PageRef} from '../../../src/tools/schemas.js'
import {fixturesAt} from '../corpus/corpus.js'

export type LivePair = {
  readonly route: string
  readonly design: DesignRef
  readonly document: string
  readonly stated: number
  readonly measure: string
  readonly checked: string
}

export const LIVE_PAIRS: readonly LivePair[] = [
  {
    route: '/pricing',
    design: {file: 'YEMLsU38sLNpNXfJbUQmmj', node: '1:8'},
    document: 'pricing-live-figma-document.json',
    stated: 390,
    measure: 'pricing-live-measure-get.json',
    checked: 'pricing-live-measure-check.json',
  },
]

const LIVE_UNDER = 'test/fixtures/live/'

const liveDirectory = fixturesAt(LIVE_UNDER)

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

const readJson = async (file: string): Promise<unknown> => JSON.parse(await readFile(liveDirectory + file, 'utf8'))

export const livePairOfDesign = (ref: DesignRef): LivePair | null =>
  LIVE_PAIRS.find((pair) => pair.design.file === ref.file && pair.design.node === ref.node) ?? null

export const livePairOfPage = (page: PageRef): LivePair | null =>
  LIVE_PAIRS.find((pair) => pair.route === page.route) ?? null

const loadLiveDocument = async (pair: LivePair): Promise<FigmaNodesDocument> =>
  FigmaNodesDocumentSchema.parse(await readJson(pair.document))

export const loadLiveMeasurement = async (pair: LivePair, widths: readonly number[]): Promise<Measurement> =>
  MeasurementSchema.parse(await readJson(widths.includes(pair.stated) ? pair.measure : pair.checked))

export const readLiveDesign = (pair: LivePair): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.tryPromise({
    try: () => loadLiveDocument(pair),
    catch: (cause) => designErrors.UNPARSED({file: pair.document, detail: readDetail(cause)}),
  }).pipe(
    Effect.flatMap((document): Effect.Effect<Tree<FomNode>, DesignError> => {
      const frame = pickFrame(document, pair.design.node)
      return frame === null
        ? Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: `${pair.design.file} ${pair.design.node}`}))
        : Effect.try({
            try: () => readFomTree(frame),
            catch: (cause) => designErrors.UNPARSED({file: pair.document, detail: readDetail(cause)}),
          })
    }),
  )
