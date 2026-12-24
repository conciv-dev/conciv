import {CHANNEL_MAX, type Color, type Components, type FomPaint, type Surface} from '../model/paint.js'
import type {AnyNode, CssomNode} from '../model/nodes.js'
import type {Agreement} from '../model/stated.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'

const {flatAreaDeltaE2000, provisionalTextAndEdgeDeltaE2000, boundNotationDeltaE2000} = MEASURED_TOLERANCES.color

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

const cubed = (value: number): number => value * value * value

const uncurved = (ratio: number): number =>
  cubed(ratio) > LAB_LINEAR_LIMIT ? cubed(ratio) : (ratio - LAB_LINEAR_OFFSET) * LAB_LINEAR_SLOPE

type Xyz = {readonly x: number; readonly y: number; readonly z: number}

type Channels = {readonly red: number; readonly green: number; readonly blue: number}

type Cones = {readonly long: number; readonly medium: number; readonly short: number}

const SRGB_TO_XYZ_D65 = {
  x: {red: 0.412_456_4, green: 0.357_576_1, blue: 0.180_437_5},
  y: {red: 0.212_672_9, green: 0.715_152_2, blue: 0.072_175},
  z: {red: 0.019_333_9, green: 0.119_192, blue: 0.950_304_1},
}

const DISPLAY_P3_TO_XYZ_D65 = {
  x: {red: 0.486_570_948_648_216_2, green: 0.265_667_693_169_093_1, blue: 0.198_217_285_234_362_5},
  y: {red: 0.228_974_564_069_748_8, green: 0.691_738_521_836_506_4, blue: 0.079_286_914_093_745},
  z: {red: 0, green: 0.045_113_381_858_902_6, blue: 1.043_944_368_900_976},
}

const throughChannels = (row: Channels, linear: Channels): number =>
  row.red * linear.red + row.green * linear.green + row.blue * linear.blue

const xyzFromLinear = (
  matrix: {readonly x: Channels; readonly y: Channels; readonly z: Channels},
  linear: Channels,
): Xyz => ({
  x: throughChannels(matrix.x, linear),
  y: throughChannels(matrix.y, linear),
  z: throughChannels(matrix.z, linear),
})

const labFromXyzD65 = (xyz: Xyz): Lab => {
  const x = curved(xyz.x / D65_WHITE.x)
  const y = curved(xyz.y / D65_WHITE.y)
  const z = curved(xyz.z / D65_WHITE.z)
  return {
    lightness: LAB_LIGHTNESS_SCALE * y - LAB_LIGHTNESS_OFFSET,
    a: LAB_RED_GREEN_SCALE * (x - y),
    b: LAB_YELLOW_BLUE_SCALE * (y - z),
  }
}

const linearChannels = (components: Components): Channels => ({
  red: linearized(components.r),
  green: linearized(components.g),
  blue: linearized(components.b),
})

const toLab = (components: Components): Lab => labFromXyzD65(xyzFromLinear(SRGB_TO_XYZ_D65, linearChannels(components)))

const OKLAB_AXES_TO_CONES = {
  long: {a: 0.396_337_777_4, b: 0.215_803_757_3},
  medium: {a: -0.105_561_345_8, b: -0.063_854_172_8},
  short: {a: -0.089_484_177_5, b: -1.291_485_548},
}

const CONES_TO_XYZ_D65 = {
  x: {long: 1.226_879_875_845_924_3, medium: -0.557_814_994_460_217_1, short: 0.281_391_045_665_964_7},
  y: {long: -0.040_575_745_214_800_8, medium: 1.112_286_803_280_317, short: -0.071_711_058_065_516_4},
  z: {long: -0.076_372_936_674_660_1, medium: -0.421_493_332_402_243_2, short: 1.586_924_019_836_781_6},
}

const throughCones = (row: Cones, cones: Cones): number =>
  row.long * cones.long + row.medium * cones.medium + row.short * cones.short

const labFromOklab = (lightness: number, a: number, b: number): Lab => {
  const cones = {
    long: cubed(lightness + OKLAB_AXES_TO_CONES.long.a * a + OKLAB_AXES_TO_CONES.long.b * b),
    medium: cubed(lightness + OKLAB_AXES_TO_CONES.medium.a * a + OKLAB_AXES_TO_CONES.medium.b * b),
    short: cubed(lightness + OKLAB_AXES_TO_CONES.short.a * a + OKLAB_AXES_TO_CONES.short.b * b),
  }
  return labFromXyzD65({
    x: throughCones(CONES_TO_XYZ_D65.x, cones),
    y: throughCones(CONES_TO_XYZ_D65.y, cones),
    z: throughCones(CONES_TO_XYZ_D65.z, cones),
  })
}

const D50_WHITE = {x: 0.964_295_676_429_567_7, y: 1, z: 0.825_104_602_510_460_2}

const D50_TO_D65 = {
  x: {x: 0.955_473_452_704_218_2, y: -0.023_098_536_874_261_4, z: 0.063_259_308_661_021_7},
  y: {x: -0.028_369_706_963_208_1, y: 1.009_995_458_005_822_6, z: 0.021_041_398_966_943},
  z: {x: 0.012_314_001_688_319_9, y: -0.020_507_696_433_477_9, z: 1.330_365_936_608_075_3},
}

const throughAxes = (row: Xyz, xyz: Xyz): number => row.x * xyz.x + row.y * xyz.y + row.z * xyz.z

const labFromCieLab = (lightness: number, a: number, b: number): Lab => {
  const yRatio = (lightness + LAB_LIGHTNESS_OFFSET) / LAB_LIGHTNESS_SCALE
  const xRatio = yRatio + a / LAB_RED_GREEN_SCALE
  const zRatio = yRatio - b / LAB_YELLOW_BLUE_SCALE
  const inD50 = {
    x: uncurved(xRatio) * D50_WHITE.x,
    y: uncurved(yRatio) * D50_WHITE.y,
    z: uncurved(zRatio) * D50_WHITE.z,
  }
  return labFromXyzD65({
    x: throughAxes(D50_TO_D65.x, inD50),
    y: throughAxes(D50_TO_D65.y, inD50),
    z: throughAxes(D50_TO_D65.z, inD50),
  })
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

const hexPairs = (digits: string): readonly string[] | null => {
  const short = digits.length === SHORT_HEX || digits.length === SHORT_HEX_WITH_ALPHA
  const long = digits.length === LONG_HEX || digits.length === LONG_HEX_WITH_ALPHA
  return short ? [...digits].map((digit) => digit + digit) : long ? (digits.match(/../g) ?? []) : null
}

const fromHex = (digits: string): Components | null => {
  const expanded = hexPairs(digits)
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
  const spoken = spokenParts(parts)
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

const COLOR_FUNCTION = /^(?<name>oklch|oklab|lch|lab|hsla?|hwb|color)\((?<parts>[^)]*)\)$/i
const PART_SEPARATOR = /[\s,/]+/

const spokenParts = (parts: string): readonly string[] => parts.split(PART_SEPARATOR).filter((part) => part.length > 0)

const PERCENT_REFERENCE = {
  oklabLightness: 1,
  oklabAxis: 0.4,
  oklchChroma: 0.4,
  cieLightness: 100,
  cieAxis: 125,
  cieChroma: 150,
  gamutChannel: 1,
}

const GRADIANS_PER_TURN = 400

const scaledPart = (part: string | undefined, percentReference: number): number | null => {
  if (part === undefined) return null
  const value = Number.parseFloat(part)
  if (!Number.isFinite(value)) return null
  return part.trim().endsWith('%') ? (value / PERCENT_MAX) * percentReference : value
}

const fractionPart = (part: string | undefined): number | null => {
  if (part === undefined) return null
  const value = Number.parseFloat(part)
  return Number.isFinite(value) ? value / PERCENT_MAX : null
}

const huePart = (part: string | undefined): number | null => {
  if (part === undefined) return null
  const value = Number.parseFloat(part)
  if (!Number.isFinite(value)) return null
  const written = part.trim().toLowerCase()
  if (written.endsWith('turn')) return value * FULL_TURN
  if (written.endsWith('grad')) return (value * FULL_TURN) / GRADIANS_PER_TURN
  if (written.endsWith('rad')) return value / RADIANS_PER_DEGREE
  return value
}

const rectangular = (chromaValue: number, hue: number): {readonly a: number; readonly b: number} => ({
  a: chromaValue * Math.cos(radians(hue)),
  b: chromaValue * Math.sin(radians(hue)),
})

const HSL_SECTOR_DEGREES = 30
const HSL_SECTORS = 12
const HSL_FALLING_EDGE = 3
const HSL_RISING_EDGE = 9
const RED_SECTOR = 0
const GREEN_SECTOR = 8
const BLUE_SECTOR = 4
const PURE_SATURATION = 1
const MID_LIGHTNESS = 0.5

const channelFromHsl = (sectorOffset: number, hue: number, saturation: number, lightness: number): number => {
  const amplitude = saturation * Math.min(lightness, 1 - lightness)
  const sector = (sectorOffset + hue / HSL_SECTOR_DEGREES) % HSL_SECTORS
  return lightness - amplitude * Math.max(-1, Math.min(sector - HSL_FALLING_EDGE, HSL_RISING_EDGE - sector, 1))
}

const componentsFromHsl = (hue: number, saturation: number, lightness: number): Components => ({
  r: channelFromHsl(RED_SECTOR, hue, saturation, lightness),
  g: channelFromHsl(GREEN_SECTOR, hue, saturation, lightness),
  b: channelFromHsl(BLUE_SECTOR, hue, saturation, lightness),
})

const componentsFromHwb = (hue: number, whiteness: number, blackness: number): Components => {
  const covered = whiteness + blackness
  if (covered >= 1) {
    const grey = whiteness / covered
    return {r: grey, g: grey, b: grey}
  }
  const pure = componentsFromHsl(hue, PURE_SATURATION, MID_LIGHTNESS)
  const span = 1 - covered
  return {r: pure.r * span + whiteness, g: pure.g * span + whiteness, b: pure.b * span + whiteness}
}

const clamped = (components: Components): Components | null =>
  inUnitRange(components.r) && inUnitRange(components.g) && inUnitRange(components.b) ? components : null

const labFromComponents = (components: Components): Lab | null => {
  const inGamut = clamped(components)
  return inGamut === null ? null : toLab(inGamut)
}

const readOklab = (spoken: readonly string[]): Lab | null => {
  const [lightnessWritten, aWritten, bWritten] = spoken
  const lightness = scaledPart(lightnessWritten, PERCENT_REFERENCE.oklabLightness)
  const a = scaledPart(aWritten, PERCENT_REFERENCE.oklabAxis)
  const b = scaledPart(bWritten, PERCENT_REFERENCE.oklabAxis)
  return lightness === null || a === null || b === null ? null : labFromOklab(lightness, a, b)
}

const readOklch = (spoken: readonly string[]): Lab | null => {
  const [lightnessWritten, chromaWritten, hueWritten] = spoken
  const lightness = scaledPart(lightnessWritten, PERCENT_REFERENCE.oklabLightness)
  const chromaValue = scaledPart(chromaWritten, PERCENT_REFERENCE.oklchChroma)
  const hue = huePart(hueWritten)
  if (lightness === null || chromaValue === null || hue === null) return null
  const axes = rectangular(chromaValue, hue)
  return labFromOklab(lightness, axes.a, axes.b)
}

const readCieLab = (spoken: readonly string[]): Lab | null => {
  const [lightnessWritten, aWritten, bWritten] = spoken
  const lightness = scaledPart(lightnessWritten, PERCENT_REFERENCE.cieLightness)
  const a = scaledPart(aWritten, PERCENT_REFERENCE.cieAxis)
  const b = scaledPart(bWritten, PERCENT_REFERENCE.cieAxis)
  return lightness === null || a === null || b === null ? null : labFromCieLab(lightness, a, b)
}

const readCieLch = (spoken: readonly string[]): Lab | null => {
  const [lightnessWritten, chromaWritten, hueWritten] = spoken
  const lightness = scaledPart(lightnessWritten, PERCENT_REFERENCE.cieLightness)
  const chromaValue = scaledPart(chromaWritten, PERCENT_REFERENCE.cieChroma)
  const hue = huePart(hueWritten)
  if (lightness === null || chromaValue === null || hue === null) return null
  const axes = rectangular(chromaValue, hue)
  return labFromCieLab(lightness, axes.a, axes.b)
}

const readHsl = (spoken: readonly string[]): Lab | null => {
  const [hueWritten, saturationWritten, lightnessWritten] = spoken
  const hue = huePart(hueWritten)
  const saturation = fractionPart(saturationWritten)
  const lightness = fractionPart(lightnessWritten)
  return hue === null || saturation === null || lightness === null
    ? null
    : labFromComponents(componentsFromHsl(hue, saturation, lightness))
}

const readHwb = (spoken: readonly string[]): Lab | null => {
  const [hueWritten, whitenessWritten, blacknessWritten] = spoken
  const hue = huePart(hueWritten)
  const whiteness = fractionPart(whitenessWritten)
  const blackness = fractionPart(blacknessWritten)
  return hue === null || whiteness === null || blackness === null
    ? null
    : labFromComponents(componentsFromHwb(hue, whiteness, blackness))
}

const SRGB_SPACE = 'srgb'
const DISPLAY_P3_SPACE = 'display-p3'

const readColorSpace = (spoken: readonly string[]): Lab | null => {
  const [spaceWritten, redWritten, greenWritten, blueWritten] = spoken
  const space = spaceWritten?.toLowerCase()
  const red = scaledPart(redWritten, PERCENT_REFERENCE.gamutChannel)
  const green = scaledPart(greenWritten, PERCENT_REFERENCE.gamutChannel)
  const blue = scaledPart(blueWritten, PERCENT_REFERENCE.gamutChannel)
  if (red === null || green === null || blue === null) return null
  const components = clamped({r: red, g: green, b: blue})
  if (components === null) return null
  if (space === SRGB_SPACE) return toLab(components)
  if (space === DISPLAY_P3_SPACE) return labFromXyzD65(xyzFromLinear(DISPLAY_P3_TO_XYZ_D65, linearChannels(components)))
  return null
}

const COLOR_FUNCTION_READERS: Readonly<Record<string, (spoken: readonly string[]) => Lab | null>> = {
  oklab: readOklab,
  oklch: readOklch,
  lab: readCieLab,
  lch: readCieLch,
  hsl: readHsl,
  hsla: readHsl,
  hwb: readHwb,
  color: readColorSpace,
}

const COLOR_SPACE_FUNCTION = 'color'
const COLOR_SPACE_ALPHA_AT = 4

const labFromColorFunction = (name: string, parts: string): Lab | null => {
  const reader = COLOR_FUNCTION_READERS[name]
  if (reader === undefined) return null
  const spoken = spokenParts(parts)
  const alphaAt = name === COLOR_SPACE_FUNCTION ? COLOR_SPACE_ALPHA_AT : ALPHA_AT
  if (readAlpha(spoken[alphaAt]) === TRANSPARENT) return null
  return reader(spoken)
}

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

export const readLab = (value: ColorValue | null | undefined): Lab | null => {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') {
    const written = COLOR_FUNCTION.exec(value.trim())
    const name = written?.groups?.name
    const parts = written?.groups?.parts
    if (name !== undefined && parts !== undefined) return labFromColorFunction(name.toLowerCase(), parts)
  }
  const components = parsed(value)
  return components === null ? null : toLab(components)
}

const TRANSPARENT_KEYWORD = 'transparent'

export const statedAlpha = (value: ColorValue): number | null => {
  if (typeof value !== 'string') return value.a ?? OPAQUE
  const text = value.trim()
  if (text.toLowerCase() === TRANSPARENT_KEYWORD) return TRANSPARENT
  const hex = HEX_COLOR.exec(text)
  if (hex?.groups?.digits !== undefined) {
    const expanded = hexPairs(hex.groups.digits)
    const alpha = expanded?.[ALPHA_AT]
    return expanded === null ? null : alpha === undefined ? OPAQUE : Number.parseInt(alpha, HEX_RADIX) / BYTE_MAX
  }
  const functional = FUNCTIONAL_COLOR.exec(text)
  if (functional?.groups?.parts !== undefined) return readAlpha(spokenParts(functional.groups.parts)[ALPHA_AT])
  const written = COLOR_FUNCTION.exec(text)
  const name = written?.groups?.name
  const parts = written?.groups?.parts
  if (name === undefined || parts === undefined) return null
  const alphaAt = name.toLowerCase() === COLOR_SPACE_FUNCTION ? COLOR_SPACE_ALPHA_AT : ALPHA_AT
  return readAlpha(spokenParts(parts)[alphaAt])
}

export const statesTransparent = (value: ColorValue | null | undefined): boolean =>
  value !== null && value !== undefined && statedAlpha(value) === TRANSPARENT

export const BACKGROUND_COLOR = 'background-color'

export const TEXT_COLOR = 'color'

export const paintProperty = (surface: Surface): string => (surface === 'flat' ? BACKGROUND_COLOR : TEXT_COLOR)

export const readComponents = (color: Color): Components => ({
  r: color.r / CHANNEL_MAX,
  g: color.g / CHANNEL_MAX,
  b: color.b / CHANNEL_MAX,
  a: color.a,
})

const readSolid = (paints: readonly FomPaint[]): Color | null => {
  for (const paint of paints) if (paint.layer === 'solid') return paint.color
  return null
}

export type DesignFill = {readonly color: Components; readonly surface: Surface; readonly variable: string | null}

const HEX_DIGITS = 2

const hexChannel = (channel: number): string =>
  Math.round(channel * BYTE_MAX)
    .toString(HEX_RADIX)
    .padStart(HEX_DIGITS, '0')

export const writtenColor = (color: Components): string => {
  const alpha = color.a ?? OPAQUE
  const channels = `${hexChannel(color.r)}${hexChannel(color.g)}${hexChannel(color.b)}`
  return alpha === OPAQUE ? `#${channels}` : `#${channels}${hexChannel(alpha)}`
}

export const readSolidComponents = (paints: readonly FomPaint[]): Components | null => {
  const solid = readSolid(paints)
  return solid === null ? null : readComponents(solid)
}

export const readSolidBinding = (paints: readonly FomPaint[]): string | null => readSolid(paints)?.token ?? null

export const readDesignFill = (node: AnyNode): DesignFill | null => {
  if (!('fills' in node)) return null
  const solid = readSolid(node.fills)
  if (solid === null) return null
  return {
    color: readComponents(solid),
    surface: node.text === null ? 'flat' : 'text-or-edge',
    variable: solid.token,
  }
}

export const readPageFill = (styles: CssomNode | undefined, surface: Surface): string | null =>
  styles?.properties[paintProperty(surface)] ?? null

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
