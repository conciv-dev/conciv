import {BACKGROUND_COLOR, deltaE2000, readLab, type ColorValue, type Surface} from '../model/paint.js'
import type {Agreement} from '../model/stated.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'

const {flatAreaDeltaE2000, provisionalTextAndEdgeDeltaE2000, boundNotationDeltaE2000} = MEASURED_TOLERANCES.color

export type PaintComparison = {
  readonly design: ColorValue
  readonly page: ColorValue
  readonly surface: Surface
  readonly variable: string | null
}

const unboundTolerance = (surface: Surface): number =>
  surface === 'flat' ? flatAreaDeltaE2000 : provisionalTextAndEdgeDeltaE2000

const colourTolerance = (input: {readonly surface: Surface; readonly variable: string | null}): number =>
  input.variable === null ? unboundTolerance(input.surface) : boundNotationDeltaE2000

const comparedWithin = (input: {
  readonly design: ColorValue
  readonly page: ColorValue
  readonly tolerance: number
}): Agreement => {
  const design = readLab(input.design)
  const page = readLab(input.page)
  if (design === null || page === null) return 'unstated'
  return deltaE2000(design, page) <= input.tolerance ? 'agrees' : 'differs'
}

export const scorePaint = (input: PaintComparison): Agreement =>
  comparedWithin({design: input.design, page: input.page, tolerance: colourTolerance(input)})

export const scoreColor = (input: {
  readonly design: ColorValue
  readonly page: ColorValue
  readonly surface: Surface
}): Agreement => comparedWithin({design: input.design, page: input.page, tolerance: unboundTolerance(input.surface)})

const SURFACE_PER_PAINTED_PROPERTY: Readonly<Record<string, Surface>> = {[BACKGROUND_COLOR]: 'flat'}

const paintSurface = (property: string): Surface => SURFACE_PER_PAINTED_PROPERTY[property] ?? 'text-or-edge'

export const readPaintAgreement = (input: {
  readonly design: ColorValue
  readonly page: ColorValue
  readonly property: string
  readonly variable: string | null
}): {readonly agreement: Agreement; readonly tolerance: number} => {
  const tolerance = colourTolerance({surface: paintSurface(input.property), variable: input.variable})
  return {agreement: comparedWithin({design: input.design, page: input.page, tolerance}), tolerance}
}
