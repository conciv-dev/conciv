import {PROVISIONAL_TEXT_AND_EDGE_DELTA_E2000} from '../bench/fill.js'
import type {Dialect} from '../model/dialect.js'
import type {Tolerances} from '../model/nodes.js'

export const MEASURED_TOLERANCES: Tolerances = {
  channelOrder: ['position', 'length', 'angle', 'area', 'color'],
  alignmentPx: 1,
  placementPercentOfSeparation: '3%',
  lengthPx: 2,
  angleDegrees: 1.5,
  areaOverlapPercent: '5%',
  color: {flatAreaDeltaE2000: 1, provisionalTextAndEdgeDeltaE2000: PROVISIONAL_TEXT_AND_EDGE_DELTA_E2000},
  spacing: {groupingWinsByRatio: '3 / 2', outrankedBy: 'containment'},
  pairingNearestRatio: 0.8,
  asymmetry: {missingCost: 3, extraCost: 1},
  reportWhenExpectedByChanceBelow: 1,
}

export const MEASURED_BAND = {incumbent: 0.05, margin: 1 - MEASURED_TOLERANCES.pairingNearestRatio, mint: 1, retire: 2}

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
