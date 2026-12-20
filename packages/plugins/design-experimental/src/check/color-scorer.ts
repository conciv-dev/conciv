import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import type {Agreement} from './spacing-scorer.js'

const {flatAreaDeltaE2000, provisionalTextAndEdgeDeltaE2000} = MEASURED_TOLERANCES.color

export type Surface = 'flat' | 'text-or-edge'

export type Components = {readonly r: number; readonly g: number; readonly b: number; readonly a?: number}

export type ColorValue = string | Components

export type Lab = {readonly lightness: number; readonly a: number; readonly b: number}

const SRGB_LINEAR_CUTOFF = 0.040_45
const SRGB_LINEAR_SLOPE = 12.92
const SRGB_OFFSET = 0.055
const SRGB_GAMMA = 2.4

const linearized = (channel: number): number =>
  channel <= SRGB_LINEAR_CUTOFF
    ? channel / SRGB_LINEAR_SLOPE
    : ((channel + SRGB_OFFSET) / (1 + SRGB_OFFSET)) ** SRGB_GAMMA

const D65_WHITE = {x: 0.950_47, y: 1, z: 1.088_83}

const LAB_LINEAR_LIMIT = (6 / 29) ** 3
const LAB_LINEAR_SLOPE = 3 * (6 / 29) ** 2
const LAB_LINEAR_OFFSET = 4 / 29
const LAB_LIGHTNESS_SCALE = 116
const LAB_LIGHTNESS_OFFSET = 16
const LAB_RED_GREEN_SCALE = 500
const LAB_YELLOW_BLUE_SCALE = 200

const curved = (ratio: number): number =>
  ratio > LAB_LINEAR_LIMIT ? Math.cbrt(ratio) : ratio / LAB_LINEAR_SLOPE + LAB_LINEAR_OFFSET

export const toLab = (components: Components): Lab => {
  const red = linearized(components.r)
  const green = linearized(components.g)
  const blue = linearized(components.b)
  const x = curved((0.412_456_4 * red + 0.357_576_1 * green + 0.180_437_5 * blue) / D65_WHITE.x)
  const y = curved((0.212_672_9 * red + 0.715_152_2 * green + 0.072_175 * blue) / D65_WHITE.y)
  const z = curved((0.019_333_9 * red + 0.119_192 * green + 0.950_304_1 * blue) / D65_WHITE.z)
  return {
    lightness: LAB_LIGHTNESS_SCALE * y - LAB_LIGHTNESS_OFFSET,
    a: LAB_RED_GREEN_SCALE * (x - y),
    b: LAB_YELLOW_BLUE_SCALE * (y - z),
  }
}

const FULL_TURN = 360
const HALF_TURN = 180
const RADIANS_PER_DEGREE = Math.PI / HALF_TURN
const CHROMA_ROLLOFF = 25 ** 7
const PARAMETRIC_LIGHTNESS = 1
const PARAMETRIC_CHROMA = 1
const PARAMETRIC_HUE = 1
const NEUTRAL_LIGHTNESS = 50
const LIGHTNESS_WEIGHT = 0.015
const LIGHTNESS_KNEE = 20
const CHROMA_WEIGHT = 0.045
const HUE_WEIGHT = 0.015
const ROTATION_PEAK_HUE = 275
const ROTATION_SPREAD = 25
const ROTATION_AMPLITUDE = 30

const radians = (degrees: number): number => degrees * RADIANS_PER_DEGREE

const chroma = (lab: Lab): number => Math.hypot(lab.a, lab.b)

const hueDegrees = (a: number, b: number): number =>
  a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / RADIANS_PER_DEGREE + FULL_TURN) % FULL_TURN

const hueFactor = (meanHue: number): number =>
  1 -
  0.17 * Math.cos(radians(meanHue - 30)) +
  0.24 * Math.cos(radians(2 * meanHue)) +
  0.32 * Math.cos(radians(3 * meanHue + 6)) -
  0.2 * Math.cos(radians(4 * meanHue - 63))

const meanHueDegrees = (first: number, second: number, chromaProduct: number): number => {
  if (chromaProduct === 0) return first + second
  if (Math.abs(first - second) <= HALF_TURN) return (first + second) / 2
  return first + second < FULL_TURN ? (first + second + FULL_TURN) / 2 : (first + second - FULL_TURN) / 2
}

const hueDifferenceDegrees = (first: number, second: number, chromaProduct: number): number => {
  if (chromaProduct === 0) return 0
  const straight = second - first
  if (Math.abs(straight) <= HALF_TURN) return straight
  return straight > HALF_TURN ? straight - FULL_TURN : straight + FULL_TURN
}

export const deltaE2000 = (design: Lab, page: Lab): number => {
  const meanChroma = (chroma(design) + chroma(page)) / 2
  const chromaLift = 0.5 * (1 - Math.sqrt(meanChroma ** 7 / (meanChroma ** 7 + CHROMA_ROLLOFF)))
  const designA = (1 + chromaLift) * design.a
  const pageA = (1 + chromaLift) * page.a
  const designChroma = Math.hypot(designA, design.b)
  const pageChroma = Math.hypot(pageA, page.b)
  const chromaProduct = designChroma * pageChroma
  const designHue = hueDegrees(designA, design.b)
  const pageHue = hueDegrees(pageA, page.b)

  const lightnessDelta = page.lightness - design.lightness
  const chromaDelta = pageChroma - designChroma
  const hueDelta =
    2 * Math.sqrt(chromaProduct) * Math.sin(radians(hueDifferenceDegrees(designHue, pageHue, chromaProduct) / 2))

  const meanLightness = (design.lightness + page.lightness) / 2
  const meanAdjustedChroma = (designChroma + pageChroma) / 2
  const meanHue = meanHueDegrees(designHue, pageHue, chromaProduct)

  const lightnessScale =
    1 +
    (LIGHTNESS_WEIGHT * (meanLightness - NEUTRAL_LIGHTNESS) ** 2) /
      Math.sqrt(LIGHTNESS_KNEE + (meanLightness - NEUTRAL_LIGHTNESS) ** 2)
  const chromaScale = 1 + CHROMA_WEIGHT * meanAdjustedChroma
  const hueScale = 1 + HUE_WEIGHT * meanAdjustedChroma * hueFactor(meanHue)

  const rotationAngle = ROTATION_AMPLITUDE * Math.exp(-(((meanHue - ROTATION_PEAK_HUE) / ROTATION_SPREAD) ** 2))
  const chromaRoll = 2 * Math.sqrt(meanAdjustedChroma ** 7 / (meanAdjustedChroma ** 7 + CHROMA_ROLLOFF))
  const rotation = -Math.sin(radians(2 * rotationAngle)) * chromaRoll

  const lightnessTerm = lightnessDelta / (PARAMETRIC_LIGHTNESS * lightnessScale)
  const chromaTerm = chromaDelta / (PARAMETRIC_CHROMA * chromaScale)
  const hueTerm = hueDelta / (PARAMETRIC_HUE * hueScale)

  return Math.sqrt(lightnessTerm ** 2 + chromaTerm ** 2 + hueTerm ** 2 + rotation * chromaTerm * hueTerm)
}

const HEX_COLOR = /^#(?<digits>[0-9a-f]+)$/i
const FUNCTIONAL_COLOR = /^rgba?\((?<parts>[^)]*)\)$/i
const HEX_RADIX = 16
const BYTE_MAX = 255
const PERCENT_MAX = 100
const SHORT_HEX = 3
const SHORT_HEX_WITH_ALPHA = 4
const LONG_HEX = 6
const LONG_HEX_WITH_ALPHA = 8
const ALPHA_AT = 3
const TRANSPARENT = 0
const OPAQUE = 1

const fromHex = (digits: string): Components | null => {
  const short = digits.length === SHORT_HEX || digits.length === SHORT_HEX_WITH_ALPHA
  const long = digits.length === LONG_HEX || digits.length === LONG_HEX_WITH_ALPHA
  const expanded = short ? [...digits].map((digit) => digit + digit) : long ? (digits.match(/../g) ?? []) : null
  if (expanded === null) return null
  const [red, green, blue, alpha] = expanded.map((pair) => Number.parseInt(pair, HEX_RADIX) / BYTE_MAX)
  if (alpha === TRANSPARENT) return null
  return red === undefined || green === undefined || blue === undefined ? null : {r: red, g: green, b: blue}
}

const fromFunctionalPart = (part: string): number | null => {
  const value = Number.parseFloat(part)
  if (!Number.isFinite(value)) return null
  return part.trim().endsWith('%') ? value / PERCENT_MAX : value / BYTE_MAX
}

const readAlpha = (part: string | undefined): number => {
  if (part === undefined) return OPAQUE
  const value = Number.parseFloat(part)
  if (!Number.isFinite(value)) return OPAQUE
  return part.trim().endsWith('%') ? value / PERCENT_MAX : value
}

const fromFunctional = (parts: string): Components | null => {
  const spoken = parts.split(/[\s,/]+/).filter((part) => part.length > 0)
  if (readAlpha(spoken[ALPHA_AT]) === TRANSPARENT) return null
  const [red, green, blue] = spoken.slice(0, ALPHA_AT).map(fromFunctionalPart)
  return red === null ||
    red === undefined ||
    green === null ||
    green === undefined ||
    blue === null ||
    blue === undefined
    ? null
    : {r: red, g: green, b: blue}
}

const inUnitRange = (channel: number): boolean => Number.isFinite(channel) && channel >= 0 && channel <= 1

const parsed = (value: ColorValue): Components | null => {
  if (typeof value !== 'string') {
    if (value.a === TRANSPARENT) return null
    return inUnitRange(value.r) && inUnitRange(value.g) && inUnitRange(value.b)
      ? {r: value.r, g: value.g, b: value.b}
      : null
  }
  const text = value.trim()
  const hex = HEX_COLOR.exec(text)
  if (hex?.groups?.digits !== undefined) return fromHex(hex.groups.digits)
  const functional = FUNCTIONAL_COLOR.exec(text)
  if (functional?.groups?.parts !== undefined) {
    const components = fromFunctional(functional.groups.parts)
    return components !== null && inUnitRange(components.r) && inUnitRange(components.g) && inUnitRange(components.b)
      ? components
      : null
  }
  return null
}

export const readLab = (value: ColorValue): Lab | null => {
  const components = parsed(value)
  return components === null ? null : toLab(components)
}

export const scoreColor = (input: {
  readonly design: ColorValue
  readonly page: ColorValue
  readonly surface: Surface
}): Agreement => {
  const design = readLab(input.design)
  const page = readLab(input.page)
  if (design === null || page === null) return 'unstated'
  const tolerance = input.surface === 'flat' ? flatAreaDeltaE2000 : provisionalTextAndEdgeDeltaE2000
  return deltaE2000(design, page) <= tolerance ? 'agrees' : 'differs'
}
