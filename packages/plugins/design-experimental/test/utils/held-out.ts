import {Effect} from 'effect'
import {readFileSync} from 'node:fs'
import {composedPairing} from './pairing.js'
import type {Band} from '../../src/model/mapping.js'
import {anchorsItsPair} from '../../src/model/edge.js'
import {edgeStanding} from '../../src/model/mapping.js'
import type {Tolerances} from '../../src/model/nodes.js'
import {KEPT_TEXT, TEXT_STRATEGIES} from '../../src/pairing/text.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import type {ConfiguredPairing} from '../../src/pairing/composition.js'
import {MODAL_OFFSET, VOTED_OFFSET} from '../../src/pairing/registry.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {
  CorpusDesignSchema,
  CorpusPageSchema,
  type CorpusSeating,
  readDesignTree,
  readPageRows,
  readPageTree,
  scoreCorpus,
} from './design-corpus.js'

export type CorpusGroup = 'tagged' | 'div'

export type CorpusPage = {
  readonly page: string
  readonly nodes: string
  readonly group: CorpusGroup
}

export const CORPUS_PAGES: readonly CorpusPage[] = [
  {page: 'chal1-figma', nodes: 'figma-tagged-nodes', group: 'tagged'},
  {page: 'chal1-figma-div', nodes: 'figma-tagged-nodes', group: 'div'},
  {page: 'chal1-figma2', nodes: 'figma2-nodes', group: 'tagged'},
  {page: 'chal1-figma3', nodes: 'figma3-tagged-nodes', group: 'tagged'},
  {page: 'chal1-figma4', nodes: 'figma4-tagged-nodes', group: 'tagged'},
  {page: 'tag2-figma4-3', nodes: 'figma4-tagged-nodes', group: 'tagged'},
  {page: 'tag2-figma4-3-div', nodes: 'figma4-tagged-nodes', group: 'div'},
  {page: 'tag2-figma5-2', nodes: 'figma5-tagged-nodes', group: 'tagged'},
  {page: 'tag2-figma5-2-div', nodes: 'figma5-tagged-nodes', group: 'div'},
  {page: 'home-panel', nodes: 'home-nodes', group: 'tagged'},
  {page: 'article-desktop', nodes: 'article-desktop-nodes', group: 'tagged'},
  {page: 'blog-listing', nodes: 'blog-listing-nodes', group: 'tagged'},
  {page: 'travel-testimonials', nodes: 'travel-testimonials-nodes', group: 'tagged'},
]

const WASSERSTEIN = 'normalized-gaussian-wasserstein'

const INTERSECTION_OVER_UNION = 'intersection-over-union'

const JONKER_VOLGENANT = 'jonker-volgenant'

const GREEDY_NEAREST_FIRST = 'greedy-nearest-first'

const EDGE_COVER = 'minimum-weight-edge-cover'

export type Setting = {
  readonly alignmentPx: number
  readonly placementPercentOfSeparation: string
  readonly lengthPx: number
  readonly areaOverlapPercent: string
  readonly groupingWinsByRatio: string
  readonly pairingNearestRatio: number
  readonly missingCost: number
  readonly extraCost: number
  readonly wrapperOpenCost: number
  readonly wrapperExtendCost: number
  readonly confidence: number
  readonly candidatesKept: number
  readonly text: string
  readonly nearness: string
  readonly frame: string
  readonly assignment: string
}

export const SHIPPED_SETTING: Setting = {
  alignmentPx: MEASURED_TOLERANCES.alignmentPx,
  placementPercentOfSeparation: MEASURED_TOLERANCES.placementPercentOfSeparation,
  lengthPx: MEASURED_TOLERANCES.lengthPx,
  areaOverlapPercent: MEASURED_TOLERANCES.areaOverlapPercent,
  groupingWinsByRatio: MEASURED_TOLERANCES.spacing.groupingWinsByRatio,
  pairingNearestRatio: MEASURED_TOLERANCES.pairingNearestRatio,
  missingCost: MEASURED_TOLERANCES.asymmetry.missingCost,
  extraCost: MEASURED_TOLERANCES.asymmetry.extraCost,
  wrapperOpenCost: MEASURED_TOLERANCES.wrapper.openCost,
  wrapperExtendCost: MEASURED_TOLERANCES.wrapper.extendCost,
  confidence: MEASURED_BAND.confidence,
  candidatesKept: CANDIDATES_KEPT,
  text: KEPT_TEXT,
  nearness: WASSERSTEIN,
  frame: MODAL_OFFSET,
  assignment: JONKER_VOLGENANT,
}

const WHOLE = 1

const readRules = (setting: Setting): Tolerances => ({
  ...MEASURED_TOLERANCES,
  alignmentPx: setting.alignmentPx,
  placementPercentOfSeparation: setting.placementPercentOfSeparation,
  lengthPx: setting.lengthPx,
  areaOverlapPercent: setting.areaOverlapPercent,
  spacing: {...MEASURED_TOLERANCES.spacing, groupingWinsByRatio: setting.groupingWinsByRatio},
  pairingNearestRatio: setting.pairingNearestRatio,
  asymmetry: {missingCost: setting.missingCost, extraCost: setting.extraCost},
  wrapper: {openCost: setting.wrapperOpenCost, extendCost: setting.wrapperExtendCost},
})

const readBand = (setting: Setting): Band => ({
  ...MEASURED_BAND,
  margin: WHOLE - setting.pairingNearestRatio,
  confidence: setting.confidence,
})

const readPairing = (setting: Setting): ConfiguredPairing => ({
  nearness: [{before: setting.frame}, {use: setting.nearness}],
  assignment: [{use: setting.assignment}, {after: EDGE_COVER}],
  text: [{use: setting.text}],
})

export type Axis = {
  readonly name: string
  readonly shown: (setting: Setting) => string
  readonly along: (setting: Setting) => readonly Setting[]
}

const numberAxis = (input: {
  readonly name: string
  readonly values: readonly number[]
  readonly read: (setting: Setting) => number
  readonly set: (setting: Setting, value: number) => Setting
}): Axis => ({
  name: input.name,
  shown: (setting) => String(input.read(setting)),
  along: (setting) => [
    setting,
    ...input.values.filter((value) => value !== input.read(setting)).map((value) => input.set(setting, value)),
  ],
})

const namedAxis = (input: {
  readonly name: string
  readonly values: readonly string[]
  readonly read: (setting: Setting) => string
  readonly set: (setting: Setting, value: string) => Setting
}): Axis => ({
  name: input.name,
  shown: (setting) => input.read(setting),
  along: (setting) => [
    setting,
    ...input.values.filter((value) => value !== input.read(setting)).map((value) => input.set(setting, value)),
  ],
})

export const AXES: readonly Axis[] = [
  numberAxis({
    name: 'alignmentPx',
    values: [0.5, 1, 2],
    read: (setting) => setting.alignmentPx,
    set: (setting, value) => ({...setting, alignmentPx: value}),
  }),
  namedAxis({
    name: 'placementPercentOfSeparation',
    values: ['2%', '3%', '5%'],
    read: (setting) => setting.placementPercentOfSeparation,
    set: (setting, value) => ({...setting, placementPercentOfSeparation: value}),
  }),
  numberAxis({
    name: 'lengthPx',
    values: [1, 2, 4],
    read: (setting) => setting.lengthPx,
    set: (setting, value) => ({...setting, lengthPx: value}),
  }),
  namedAxis({
    name: 'areaOverlapPercent',
    values: ['3%', '5%', '8%'],
    read: (setting) => setting.areaOverlapPercent,
    set: (setting, value) => ({...setting, areaOverlapPercent: value}),
  }),
  namedAxis({
    name: 'groupingWinsByRatio',
    values: ['5 / 4', '3 / 2', '2 / 1'],
    read: (setting) => setting.groupingWinsByRatio,
    set: (setting, value) => ({...setting, groupingWinsByRatio: value}),
  }),
  numberAxis({
    name: 'pairingNearestRatio',
    values: [0.7, 0.8, 0.9],
    read: (setting) => setting.pairingNearestRatio,
    set: (setting, value) => ({...setting, pairingNearestRatio: value}),
  }),
  numberAxis({
    name: 'missingCost',
    values: [2, 3, 5],
    read: (setting) => setting.missingCost,
    set: (setting, value) => ({...setting, missingCost: value}),
  }),
  numberAxis({
    name: 'extraCost',
    values: [0.5, 1, 2],
    read: (setting) => setting.extraCost,
    set: (setting, value) => ({...setting, extraCost: value}),
  }),
  numberAxis({
    name: 'wrapperOpenCost',
    values: [0.5, 1, 2],
    read: (setting) => setting.wrapperOpenCost,
    set: (setting, value) => ({...setting, wrapperOpenCost: value}),
  }),
  numberAxis({
    name: 'wrapperExtendCost',
    values: [0.25, 0.5, 0.75],
    read: (setting) => setting.wrapperExtendCost,
    set: (setting, value) => ({...setting, wrapperExtendCost: value}),
  }),
  numberAxis({
    name: 'confidence',
    values: [0.15, 0.28, 0.4],
    read: (setting) => setting.confidence,
    set: (setting, value) => ({...setting, confidence: value}),
  }),
  numberAxis({
    name: 'candidatesKept',
    values: [4, 8, 12],
    read: (setting) => setting.candidatesKept,
    set: (setting, value) => ({...setting, candidatesKept: value}),
  }),
  namedAxis({
    name: 'text',
    values: [...TEXT_STRATEGIES],
    read: (setting) => setting.text,
    set: (setting, value) => ({...setting, text: value}),
  }),
  namedAxis({
    name: 'nearness',
    values: [WASSERSTEIN, INTERSECTION_OVER_UNION],
    read: (setting) => setting.nearness,
    set: (setting, value) => ({...setting, nearness: value}),
  }),
  namedAxis({
    name: 'frame',
    values: [MODAL_OFFSET, VOTED_OFFSET],
    read: (setting) => setting.frame,
    set: (setting, value) => ({...setting, frame: value}),
  }),
  namedAxis({
    name: 'assignment',
    values: [JONKER_VOLGENANT, GREEDY_NEAREST_FIRST],
    read: (setting) => setting.assignment,
    set: (setting, value) => ({...setting, assignment: value}),
  }),
]

export type PageScore = {
  readonly labels: number
  readonly correct: number
  readonly wrong: number
  readonly doubted: number
  readonly abstained: number
}

const SOLVE_BUDGET = {ms: 600_000}

const solvePage = (input: {
  readonly corpus: string
  readonly page: CorpusPage
  readonly setting: Setting
}): Promise<PageScore> => {
  const read = (name: string): unknown => JSON.parse(readFileSync(`${input.corpus}/${name}.json`, 'utf8'))
  const nodes = CorpusDesignSchema.parse(read(input.page.nodes)).nodes
  const rows = readPageRows(CorpusPageSchema.parse(read(`${input.page.page}-dom`)))
  return Effect.runPromise(
    Effect.gen(function* settle() {
      const composed = yield* composedPairing(readPairing(input.setting))
      const solved = yield* runPairing({
        kind: 'fom-dom',
        left: readDesignTree(nodes),
        right: readPageTree(rows),
        seeds: [],
        previous: null,
        explained: null,
        carried: null,
        pairing: composed.pairing,
        deadline: SOLVE_BUDGET,
        rules: readRules(input.setting),
        dialect: NO_DIALECT,
        band: readBand(input.setting),
        keep: input.setting.candidatesKept,
        revision: input.page.page,
      })
      const seats = new Map<string, CorpusSeating>()
      for (const edge of solved.value.edges)
        if (edge.kind === 'fom-dom' && anchorsItsPair(edge)) {
          if (seats.has(edge.left.key))
            throw new Error(`${input.page.page} anchors ${edge.left.key} on a second element`)
          const standing = solved.value.at(edgeStanding(edge))
          if (standing === null) throw new Error(`${input.page.page} states no standing for ${edge.left.key}`)
          seats.set(edge.left.key, {element: edge.right.key, standing: standing.state})
        }
      const scored = scoreCorpus({nodes, rows, seats})
      return {
        labels: scored.withTruth,
        correct: scored.correct,
        wrong: scored.wrong,
        doubted: scored.doubted,
        abstained: scored.abstained,
      }
    }),
  )
}

export type ScoreReader = (input: {readonly page: CorpusPage; readonly setting: Setting}) => Promise<PageScore>

export const corpusScorer = (input: {readonly corpus: string; readonly cache: Map<string, PageScore>}): ScoreReader => {
  const {corpus, cache} = input
  return async ({page, setting}) => {
    const key = `${page.page}|${JSON.stringify(setting)}`
    const held = cache.get(key)
    if (held !== undefined) return held
    const scored = await solvePage({corpus, page, setting})
    cache.set(key, scored)
    return scored
  }
}

const NOTHING = 0

export const pooled = (scores: readonly PageScore[]): PageScore =>
  scores.reduce(
    (sum, one) => ({
      labels: sum.labels + one.labels,
      correct: sum.correct + one.correct,
      wrong: sum.wrong + one.wrong,
      doubted: sum.doubted + one.doubted,
      abstained: sum.abstained + one.abstained,
    }),
    {labels: NOTHING, correct: NOTHING, wrong: NOTHING, doubted: NOTHING, abstained: NOTHING},
  )

const scoreOver = async (input: {
  readonly pages: readonly CorpusPage[]
  readonly setting: Setting
  readonly score: ScoreReader
}): Promise<readonly PageScore[]> => {
  const scores: PageScore[] = []
  for (const page of input.pages) scores.push(await input.score({page, setting: input.setting}))
  return scores
}

export type Prefers = (one: PageScore, other: PageScore) => boolean

export const MORE_SEATS: Prefers = (one, other) =>
  one.correct > other.correct || (one.correct === other.correct && one.wrong < other.wrong)

export const FEWER_MISSEATS: Prefers = (one, other) =>
  one.wrong < other.wrong || (one.wrong === other.wrong && one.correct > other.correct)

const stepAlong = async (input: {
  readonly axis: Axis
  readonly held: Setting
  readonly pages: readonly CorpusPage[]
  readonly prefers: Prefers
  readonly score: ScoreReader
}): Promise<Setting> => {
  let best = input.held
  let bestScore = pooled(await scoreOver({pages: input.pages, setting: input.held, score: input.score}))
  for (const candidate of input.axis.along(input.held)) {
    if (candidate === input.held) continue
    const scored = pooled(await scoreOver({pages: input.pages, setting: candidate, score: input.score}))
    if (input.prefers(scored, bestScore)) {
      best = candidate
      bestScore = scored
    }
  }
  return best
}

const selectSetting = async (input: {
  readonly from: Setting
  readonly axes: readonly Axis[]
  readonly pages: readonly CorpusPage[]
  readonly rounds: number
  readonly prefers: Prefers
  readonly score: ScoreReader
}): Promise<{readonly setting: Setting; readonly rounds: number; readonly moves: readonly string[]}> => {
  let held = input.from
  const moves: string[] = []
  let ran = NOTHING
  for (let round = NOTHING; round < input.rounds; round += 1) {
    ran = round + WHOLE
    let moved = false
    for (const axis of input.axes) {
      const best = await stepAlong({axis, held, pages: input.pages, prefers: input.prefers, score: input.score})
      if (best === held) continue
      moves.push(`${axis.name}=${axis.shown(best)}`)
      held = best
      moved = true
    }
    if (!moved) break
  }
  return {setting: held, rounds: ran, moves}
}

export type Fold = {
  readonly page: CorpusPage
  readonly selected: Setting
  readonly moves: readonly string[]
  readonly heldOut: PageScore
  readonly shipped: PageScore
}

export const leaveOnePageOut = async (input: {
  readonly pages: readonly CorpusPage[]
  readonly from: Setting
  readonly axes: readonly Axis[]
  readonly rounds: number
  readonly prefers: Prefers
  readonly score: ScoreReader
}): Promise<readonly Fold[]> => {
  const folds: Fold[] = []
  for (const page of input.pages) {
    const trained = await selectSetting({
      from: input.from,
      axes: input.axes,
      pages: input.pages.filter((other) => other.page !== page.page),
      rounds: input.rounds,
      prefers: input.prefers,
      score: input.score,
    })
    folds.push({
      page,
      selected: trained.setting,
      moves: trained.moves,
      heldOut: await input.score({page, setting: trained.setting}),
      shipped: await input.score({page, setting: input.from}),
    })
  }
  return folds
}

export const SELECTION_ROUNDS = 2

const PLACES = 4

export const readRate = (score: PageScore): number =>
  score.labels === NOTHING ? NOTHING : Number((score.correct / score.labels).toFixed(PLACES))

export const readUnmisseatedRate = (score: PageScore): number =>
  score.labels === NOTHING ? NOTHING : Number(((score.labels - score.wrong) / score.labels).toFixed(PLACES))

export const inGroup = (folds: readonly Fold[], group: CorpusGroup): readonly Fold[] =>
  folds.filter((fold) => fold.page.group === group)

export const poolHeldOut = (folds: readonly Fold[]): PageScore => pooled(folds.map((fold) => fold.heldOut))

export const poolShipped = (folds: readonly Fold[]): PageScore => pooled(folds.map((fold) => fold.shipped))

export type AxisReading = {
  readonly correct: number
  readonly wrong: number
  readonly doubted: number
  readonly abstained: number
}

export const readSensitivity = async (input: {
  readonly score: ScoreReader
}): Promise<Readonly<Record<string, AxisReading>>> => {
  const table: Record<string, AxisReading> = {}
  for (const axis of AXES)
    for (const candidate of axis.along(SHIPPED_SETTING)) {
      if (candidate === SHIPPED_SETTING) continue
      const total = pooled(await scoreOver({pages: CORPUS_PAGES, setting: candidate, score: input.score}))
      table[`${axis.name}=${axis.shown(candidate)}`] = {
        correct: total.correct,
        wrong: total.wrong,
        doubted: total.doubted,
        abstained: total.abstained,
      }
    }
  return table
}

export const readContest = async (input: {
  readonly score: ScoreReader
  readonly against: Setting
}): Promise<readonly number[]> => {
  const differences: number[] = []
  for (const page of CORPUS_PAGES) {
    const shipped = await input.score({page, setting: SHIPPED_SETTING})
    const other = await input.score({page, setting: input.against})
    differences.push(shipped.correct - other.correct)
  }
  return differences
}
