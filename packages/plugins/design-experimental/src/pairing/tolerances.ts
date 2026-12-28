import type {Dialect} from '../model/dialect.js'
import type {Read} from '../model/stated.js'
import type {Tolerances} from '../model/nodes.js'

export const MEASURED_TOLERANCES: Tolerances = {
  channelOrder: ['position', 'length', 'angle', 'area', 'color'],
  alignmentPx: 1,
  placementPercentOfSeparation: '3%',
  lengthPx: 2,
  angleDegrees: 1.5,
  areaOverlapPercent: '5%',
  color: {flatAreaDeltaE2000: 1, provisionalTextAndEdgeDeltaE2000: 2.3, boundNotationDeltaE2000: 3.5},
  spacing: {groupingWinsByRatio: '3 / 2', outrankedBy: 'containment'},
  pairingNearestRatio: 0.8,
  asymmetry: {missingCost: 3, extraCost: 1},
  wrapper: {openCost: 1, extendCost: 0.5},
  reportWhenExpectedByChanceBelow: 1,
}

const PAIR_ENDS = 2

export const beyondChance = (cost: number): number => PAIR_ENDS * Math.log(cost)

const AUTHORED_FLOOR = {lengthPx: 0.5}

export const lengthFloor = (read: Read): number =>
  read === 'declared' ? AUTHORED_FLOOR.lengthPx : MEASURED_TOLERANCES.lengthPx

export const MEASURED_BAND = {
  incumbent: 0.05,
  margin: 1 - MEASURED_TOLERANCES.pairingNearestRatio,
  confidence: 0.28,
  scored: 0.77,
  mint: 1,
  retire: 2,
}

export const NO_DIALECT: Dialect = {
  tokens: [],
  utilities: [],
  scale: null,
  authored: () => null,
  containerQueries: false,
}

export const PAGE_WIDTHS: readonly number[] = [1280]

export const GET_DEADLINE = {ms: 30_000}

export const CHECK_DEADLINE = {ms: 15_000}

export const MEASURE_RESERVE = {ms: 10_000}

export const PIXELS_DEADLINE = {ms: 5_000}

export const MEASURE_REPLY_CEILING = {bytes: 8 * 1024 * 1024}
