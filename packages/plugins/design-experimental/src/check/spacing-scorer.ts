import {scoreWords} from './text-scorer.js'
import {scorePaint} from '../pairing/paint-agreement.js'
import type {Agreement, Read, Spacing, Stated} from '../model/stated.js'
import {lengthFloor, MEASURED_TOLERANCES} from '../pairing/tolerances.js'

const {spacing, alignmentPx, placementPercentOfSeparation} = MEASURED_TOLERANCES

const NOTHING = 0

const A_WHOLE_SHARE_IN_PERCENT = 100

const RATIO = ((): number => {
  const [over, under] = spacing.groupingWinsByRatio.split('/').map((part) => Number.parseFloat(part.trim()))
  return over === undefined || under === undefined || under === NOTHING ? 1 : over / under
})()

const PERCENT = Number.parseFloat(placementPercentOfSeparation) / 100

const groups = (held: Spacing): boolean => {
  if (held.contained) return true
  if (held.around === NOTHING) return held.inside === NOTHING
  return held.inside * RATIO <= held.around
}

export const scoreSpacing = (design: Spacing, page: Spacing): Agreement =>
  groups(design) === groups(page) ? 'agrees' : 'differs'

export const scorePlacement = (input: {
  readonly design: number
  readonly page: number
  readonly apart: number
}): Agreement => {
  const drift = Math.abs(input.design - input.page)
  const budget = input.apart <= alignmentPx ? alignmentPx : Math.max(alignmentPx, input.apart * PERCENT)
  return drift <= budget ? 'agrees' : 'differs'
}

const scoreInset = (design: Spacing, page: Spacing): Agreement =>
  design.contained || page.contained ? 'unstated' : scoreSpacing(design, page)

export const scoreLength = (input: {readonly design: number; readonly page: number; readonly read: Read}): Agreement =>
  Math.abs(input.design - input.page) <= lengthFloor(input.read) ? 'agrees' : 'differs'

export const FILLED_SHARE_BAND = Number.parseFloat(MEASURED_TOLERANCES.areaOverlapPercent) / A_WHOLE_SHARE_IN_PERCENT

export const scoreShare = (input: {readonly design: number; readonly page: number}): Agreement =>
  Math.abs(input.design - input.page) <= FILLED_SHARE_BAND ? 'agrees' : 'differs'

export const scoreStated = (stated: Stated): Agreement => {
  if (stated.spacing !== null) return scoreSpacing(stated.spacing.design, stated.spacing.page)
  if (stated.inset !== null) return scoreInset(stated.inset.design, stated.inset.page)
  if (stated.size !== null) return scoreLength(stated.size)
  if (stated.share !== null) return scoreShare(stated.share)
  if (stated.separation !== null) return scorePlacement(stated.separation)
  if (stated.paint !== null) return scorePaint(stated.paint)
  if (stated.words !== null) return scoreWords(stated.words)
  return 'unstated'
}
