import {readLengthPx} from './length.js'

export type Typography = {
  readonly family: string | null
  readonly style: string | null
  readonly postScript: string | null
  readonly weight: number | null
  readonly size: number | null
  readonly lineHeight: number | null
  readonly letterSpacing: number | null
  readonly italic: boolean | null
  readonly capHeight: number | null
  readonly baseline: number | null
}

export const FONT_SIZE = 'font-size'

export const FONT_WEIGHT = 'font-weight'

export const LINE_HEIGHT = 'line-height'

export const LETTER_SPACING = 'letter-spacing'

const NORMAL = 'normal'

const NO_SPACING = 0

const TIMES_THE_FONT_SIZE = /^(-?\d+(?:\.\d+)?)(em)?$/u

export const readTypeLength = (input: {
  readonly property: string
  readonly value: string | undefined
  readonly fontSize: number | null
}): number | null => {
  const written = (input.value ?? '').trim().toLowerCase()
  if (written === '') return null
  if (written === NORMAL) return input.property === LETTER_SPACING ? NO_SPACING : null
  const absolute = readLengthPx(written)
  if (absolute !== null) return absolute
  const read = TIMES_THE_FONT_SIZE.exec(written)
  const times = read?.[1]
  if (read === null || times === undefined) return null
  if (Number(times) === NO_SPACING) return NO_SPACING
  if (input.fontSize === null) return null
  if (read[2] === undefined && input.property !== LINE_HEIGHT) return null
  return Number(times) * input.fontSize
}

const SLANTS: readonly string[] = ['italic', 'oblique']

const APART_FROM_LETTERS = /[^a-z]+/u

const STYLE_WEIGHTS: Readonly<Record<string, number>> = {
  thin: 100,
  hairline: 100,
  extralight: 200,
  ultralight: 200,
  light: 300,
  regular: 400,
  normal: 400,
  book: 400,
  medium: 500,
  semibold: 600,
  demibold: 600,
  bold: 700,
  extrabold: 800,
  ultrabold: 800,
  black: 900,
  heavy: 900,
}

export type Slant = 'italic' | 'upright'

export const FONT_STYLE = 'font-style'

export const namesASlant = (style: string): boolean =>
  style
    .toLowerCase()
    .split(APART_FROM_LETTERS)
    .some((word) => SLANTS.includes(word))

export const readStatedSlant = (input: {
  readonly italic: boolean | null
  readonly style: string | null
}): Slant | null => {
  if (input.italic !== null) return input.italic ? 'italic' : 'upright'
  if (input.style === null) return null
  return namesASlant(input.style) ? 'italic' : null
}

export const readRenderedSlant = (value: string | null | undefined): Slant | null => {
  const written = (value ?? '').trim().toLowerCase()
  if (written === '') return null
  if (written === NORMAL) return 'upright'
  return namesASlant(written) ? 'italic' : null
}

export const readStyleWeight = (style: string | null | undefined): number | null => {
  const named = (style ?? '')
    .toLowerCase()
    .split(APART_FROM_LETTERS)
    .filter((word) => word !== '' && !SLANTS.includes(word))
    .join('')
  return STYLE_WEIGHTS[named] ?? null
}

const WRITTEN_WEIGHTS: Readonly<Record<string, number>> = {normal: 400, bold: 700}

export const readRenderedWeight = (value: string | null | undefined): number | null => {
  const written = (value ?? '').trim().toLowerCase()
  const named = WRITTEN_WEIGHTS[written]
  if (named !== undefined) return named
  const counted = Number(written)
  return written !== '' && Number.isFinite(counted) ? counted : null
}

export type TextCase = 'original' | 'upper' | 'lower' | 'title' | 'small-caps'

const TEXT_CASES: Readonly<Record<string, TextCase>> = {
  upper: 'upper',
  uppercase: 'upper',
  lower: 'lower',
  lowercase: 'lower',
  title: 'title',
  capitalize: 'title',
  small_caps: 'small-caps',
  'small-caps': 'small-caps',
  small_caps_forced: 'small-caps',
  original: 'original',
  none: 'original',
}

export const readTextCase = (word: string | null | undefined): TextCase =>
  TEXT_CASES[(word ?? '').trim().toLowerCase()] ?? 'original'

export type TextAlign = {
  readonly horizontal: 'left' | 'right' | 'center' | 'justified' | null
  readonly vertical: 'top' | 'center' | 'bottom' | null
}

export type TextRun = {
  readonly content: string | null
  readonly typography: Typography
  readonly case: TextCase
  readonly align: TextAlign | null
}

export type TextWithRuns = TextRun & {readonly runs?: readonly TextRun[]}

export const TYPOGRAPHY_PROPERTIES = [
  'family',
  'style',
  'postScript',
  'weight',
  'size',
  'lineHeight',
  'letterSpacing',
  'italic',
  'capHeight',
  'baseline',
] as const

export type TypographyProperty = (typeof TYPOGRAPHY_PROPERTIES)[number]

export type RunShared = {readonly typography: Typography; readonly mixed: readonly TypographyProperty[]}

export const readRunShared = (text: TextWithRuns): RunShared => {
  const mixed: TypographyProperty[] = []
  const shared = <K extends TypographyProperty>(property: K): Typography[K] | null => {
    const {runs} = text
    const first = runs?.[0]
    if (runs === undefined || first === undefined) return text.typography[property]
    const value = first.typography[property]
    if (runs.some((run) => run.typography[property] === null)) return null
    if (runs.every((run) => run.typography[property] === value)) return value
    mixed.push(property)
    return null
  }
  return {
    typography: {
      family: shared('family'),
      style: shared('style'),
      postScript: shared('postScript'),
      weight: shared('weight'),
      size: shared('size'),
      lineHeight: shared('lineHeight'),
      letterSpacing: shared('letterSpacing'),
      italic: shared('italic'),
      capHeight: shared('capHeight'),
      baseline: shared('baseline'),
    },
    mixed,
  }
}

export const readTypeLengths = (text: TextWithRuns | null): readonly (readonly [string, number | null])[] => {
  if (text === null) return []
  const {size, lineHeight, letterSpacing} = readRunShared(text).typography
  return [
    [FONT_SIZE, size],
    [LINE_HEIGHT, lineHeight],
    [LETTER_SPACING, letterSpacing],
  ]
}
