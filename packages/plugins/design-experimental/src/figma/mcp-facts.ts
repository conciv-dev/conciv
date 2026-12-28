import type {Flow} from '../hints/flow.js'
import {readCornersBy, readInsetsBy, type Axis, type Corners, type Insets, type InsetSide} from '../model/geometry.js'
import type {AutoLayout, FomEffect, FomGrowth, FomShadow, FomSizing, FomStroke} from '../model/nodes.js'
import {CHANNEL_MAX, type Color, type FomPaint} from '../model/paint.js'
import {readTextCase, type TextAlign, type TextRun, type Typography} from '../model/typography.js'
import type {McpStyles} from './mcp-context.js'

export type McpFacts = {
  readonly clips: boolean
  readonly stroke: FomStroke | null
  readonly effects: readonly FomEffect[]
  readonly autoLayout: AutoLayout | null
  readonly sizing: FomSizing | null
  readonly radius: Corners | null
  readonly fills: readonly FomPaint[]
  readonly text: TextRun | null
  readonly variables: Readonly<Record<string, string>>
}

const UNMEASURED = 0
const UNREAD = null

const HEX = 16

const SHORT_HEX = 4

const LONG_HEX = 7

const ALPHA_HEX = 9

const OPAQUE = 1

const ROW: AutoLayout['axis'] = 'row'

const STYLED = /^(?<prefix>[a-z]+|[a-z]+-[a-z-]+?)-\[(?:(?<kind>[a-z-]+):)?(?<value>.+)\]$/u

const BOUND = /^var\(--(?<name>[^,)]+?)(?:,(?<fallback>.*))?\)$/u

const ALIGNS: Readonly<Record<string, Flow['align']>> = {
  'items-start': 'start',
  'items-center': 'center',
  'items-end': 'end',
  'items-baseline': 'baseline',
  'items-stretch': 'stretch',
}

const JUSTIFIES: Readonly<Record<string, Flow['justify']>> = {
  'justify-start': 'start',
  'justify-center': 'center',
  'justify-end': 'end',
  'justify-between': 'between',
}

const BOX_SHADOW_BLUR_RADIUS = 'boxShadow'

const DROP_SHADOW_FILTER_DEVIATION = 'dropShadowFilter'

const PROPERTIES: Readonly<Record<string, readonly string[]>> = {
  gap: ['itemSpacing'],
  p: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'],
  px: ['paddingLeft', 'paddingRight'],
  py: ['paddingTop', 'paddingBottom'],
  pt: ['paddingTop'],
  pr: ['paddingRight'],
  pb: ['paddingBottom'],
  pl: ['paddingLeft'],
  bg: ['fills'],
  rounded: ['cornerRadius'],
  border: ['strokes'],
  shadow: [BOX_SHADOW_BLUR_RADIUS],
  'drop-shadow': [DROP_SHADOW_FILTER_DEVIATION],
  leading: ['lineHeight'],
  tracking: ['letterSpacing'],
}

const KINDED: Readonly<Record<string, string>> = {
  'text:color': 'fills',
  'text:length': 'fontSize',
  'font:family-name': 'fontFamily',
  'font:': 'fontWeight',
}

const KEYWORDS: Readonly<Record<string, Color>> = {
  white: {r: CHANNEL_MAX, g: CHANNEL_MAX, b: CHANNEL_MAX, a: OPAQUE, token: null},
  black: {r: UNMEASURED, g: UNMEASURED, b: UNMEASURED, a: OPAQUE, token: null},
}

type Styled = {readonly property: string; readonly value: string | null; readonly token: string | null}

export const variableKey = (name: string): string => name.toLowerCase().replaceAll(' ', '-')

const listProperties = (prefix: string, kind: string | undefined): readonly string[] => {
  const kinded = KINDED[`${prefix}:${kind ?? ''}`]
  if (kinded !== undefined) return [kinded]
  return kind === undefined ? (PROPERTIES[prefix] ?? []) : []
}

const readBound = (written: string): {readonly value: string | null; readonly token: string | null} => {
  const found = BOUND.exec(written)?.groups
  if (found === undefined) return {value: written, token: null}
  return {value: found.fallback ?? UNREAD, token: found.name ?? UNREAD}
}

const FONT = 'font'

const FAMILY_NAME = 'family-name'

const QUOTED = /^(?<quote>["']).+\k<quote>$/u

const namesAFace = (prefix: string, value: string | null): boolean =>
  prefix === FONT && value !== null && QUOTED.test(value.trim())

const styledWord = (word: string): readonly Styled[] => {
  const found = STYLED.exec(word)?.groups
  if (found === undefined) return []
  const prefix = found.prefix ?? ''
  const bound = readBound(found.value ?? '')
  const kind = found.kind ?? (namesAFace(prefix, bound.value) ? FAMILY_NAME : undefined)
  return listProperties(prefix, kind).map((property) => ({property, ...bound}))
}

const styledWords = (classes: readonly string[]): readonly Styled[] => classes.flatMap(styledWord)

const valued = (styled: readonly Styled[], property: string): string | null =>
  styled.find((one) => one.property === property)?.value ?? null

const readLength = (styled: readonly Styled[], property: string): number | null => {
  const written = valued(styled, property)
  if (written === null) return null
  const measure = Number(written.replace('px', ''))
  return Number.isFinite(measure) ? measure : null
}

const PADDING_OF: Readonly<Record<InsetSide, string>> = {
  top: 'paddingTop',
  right: 'paddingRight',
  bottom: 'paddingBottom',
  left: 'paddingLeft',
}

const AN_UTILITY_THE_CODE_LEAVES_OUT_PADS_NOTHING = 0

const readPadding = (styled: readonly Styled[]): Insets =>
  readInsetsBy((side) => readLength(styled, PADDING_OF[side]) ?? AN_UTILITY_THE_CODE_LEAVES_OUT_PADS_NOTHING)

const readCorners = (styled: readonly Styled[]): Corners | null => {
  const every = readLength(styled, 'cornerRadius')
  return every === null ? null : readCornersBy(() => every)
}

const namedBy = (classes: readonly string[], named: Readonly<Record<string, Flow['align']>>): Flow['align'] | null => {
  const word = classes.find((one) => named[one] !== undefined)
  return word === undefined ? null : (named[word] ?? null)
}

const CLIPPING: readonly string[] = ['overflow-clip', 'overflow-hidden']

const readClips = (classes: readonly string[]): boolean => classes.some((word) => CLIPPING.includes(word))

const readAutoLayout = (classes: readonly string[], styled: readonly Styled[]): AutoLayout | null => {
  if (!classes.includes('flex')) return null
  const justify = classes.find((one) => JUSTIFIES[one] !== undefined)
  return {
    axis: classes.includes('flex-col') ? 'column' : ROW,
    gap: readLength(styled, 'itemSpacing'),
    padding: readPadding(styled),
    align: namedBy(classes, ALIGNS) ?? 'start',
    justify: justify === undefined ? 'start' : (JUSTIFIES[justify] ?? 'start'),
    wrap: classes.includes('flex-wrap'),
    grow: classes.includes('grow'),
  }
}

const channel = (text: string, at: number, width: number): number => {
  const part = text.slice(at, at + width)
  return Number.parseInt(width === 1 ? `${part}${part}` : part, HEX)
}

const hexColor = (text: string, token: string | null): Color | null => {
  const width = text.length === SHORT_HEX ? 1 : 2
  if (text.length !== SHORT_HEX && text.length !== LONG_HEX && text.length !== ALPHA_HEX) return null
  const alpha = text.length === ALPHA_HEX ? channel(text, LONG_HEX, width) / CHANNEL_MAX : OPAQUE
  const color = {
    r: channel(text, 1, width),
    g: channel(text, 1 + width, width),
    b: channel(text, 1 + width + width, width),
    a: alpha,
    token,
  }
  return Number.isFinite(color.r + color.g + color.b) ? color : null
}

type Spelling = Readonly<Record<string, string>>

const asTheFileNamesIt = (token: string | null, names: Spelling): string | null =>
  token === null ? null : (names[variableKey(token)] ?? token)

const readColor = (styled: readonly Styled[], property: string, names: Spelling): Color | null => {
  const painted = styled.find((one) => one.property === property)
  if (painted === undefined || painted.value === UNREAD) return null
  const token = asTheFileNamesIt(painted.token, names)
  if (painted.value.startsWith('#')) return hexColor(painted.value, token)
  const keyword = KEYWORDS[painted.value]
  return keyword === undefined ? null : {...keyword, token}
}

const readPaints = (styled: readonly Styled[], property: string, names: Spelling): readonly FomPaint[] => {
  const color = readColor(styled, property, names)
  return color === null ? [] : [{layer: 'solid', color}]
}

const CAST: FomShadow['layer'] = 'drop-shadow'

const SHADOW_PLACES = 3

const NO_SPREAD = 0

const readPaintWord = (word: string): Color | null => {
  if (word.startsWith('#')) return hexColor(word, null)
  return KEYWORDS[word] ?? null
}

type CastParts = {readonly lengths: readonly number[]; readonly color: Color}

const readCastParts = (written: string): CastParts | null => {
  const parts = written.split('_').filter((part) => part !== '')
  const painted = parts.at(-1)
  const color = painted === undefined ? null : readPaintWord(painted)
  if (color === null) return null
  const lengths = parts.slice(0, -1).map((part) => Number(part.replace('px', '')))
  if (lengths.length < SHADOW_PLACES || lengths.some((length) => !Number.isFinite(length))) return null
  return {lengths, color}
}

const readCast = (written: string): FomShadow | null => {
  const read = readCastParts(written)
  if (read === null) return null
  const [x, y, blur, spread] = read.lengths
  return {
    layer: CAST,
    x: x ?? NO_SPREAD,
    y: y ?? NO_SPREAD,
    blur: blur ?? NO_SPREAD,
    spread: spread ?? NO_SPREAD,
    color: read.color,
  }
}

const BLUR_RADIUS_PER_STANDARD_DEVIATION = 2

const SPREAD_A_FILTER_NEVER_STATES = null

const readFilteredCast = (written: string): FomShadow | null => {
  const read = readCastParts(written)
  if (read === null) return null
  const [x, y, deviation] = read.lengths
  return {
    layer: CAST,
    x: x ?? NO_SPREAD,
    y: y ?? NO_SPREAD,
    blur: (deviation ?? NO_SPREAD) * BLUR_RADIUS_PER_STANDARD_DEVIATION,
    spread: SPREAD_A_FILTER_NEVER_STATES,
    color: read.color,
  }
}

const CAST_FORMS: Readonly<Record<string, (written: string) => FomShadow | null>> = {
  [BOX_SHADOW_BLUR_RADIUS]: readCast,
  [DROP_SHADOW_FILTER_DEVIATION]: readFilteredCast,
}

const readEffects = (styled: readonly Styled[]): readonly FomEffect[] =>
  styled.flatMap((one) => {
    const form = CAST_FORMS[one.property]
    if (form === undefined || one.value === UNREAD) return []
    return one.value.split(',').flatMap((written) => {
      const cast = form(written)
      return cast === null ? [] : [cast]
    })
  })

const DRAWN_BY_THE_WORD = 1

const BORDER_WEIGHT = /^border-(?<px>\d+)$/u

const INSIDE: FomStroke['align'] = 'inside'

const readStrokeWeight = (classes: readonly string[]): number | null => {
  const numbered = classes.flatMap((word) => {
    const found = BORDER_WEIGHT.exec(word)?.groups?.px
    return found === undefined ? [] : [Number(found)]
  })
  const [weight] = numbered
  if (weight !== undefined) return weight
  return classes.includes('border') ? DRAWN_BY_THE_WORD : null
}

const readStroke = (classes: readonly string[], styled: readonly Styled[], names: Spelling): FomStroke | null => {
  const weight = readStrokeWeight(classes)
  if (weight === null) return null
  return {align: INSIDE, weight, sides: null, paints: readPaints(styled, 'strokes', names)}
}

const NAMES_NOTHING = ''

const readFamily = (styled: readonly Styled[]): string | null => {
  const stated = valued(styled, 'fontFamily')
  if (stated === null) return UNREAD
  const named = stated.replaceAll("'", '').replaceAll('"', '').replaceAll('_', ' ').trim()
  return named === NAMES_NOTHING ? UNREAD : named
}

const SLANTED: readonly string[] = ['italic', 'oblique']

const readSlant = (styled: readonly Styled[]): boolean | null => {
  const stated = valued(styled, 'fontStyle')
  return stated === null ? UNREAD : SLANTED.includes(stated.trim().toLowerCase())
}

const TEXT_ALIGNS: Readonly<Record<string, TextAlign['horizontal']>> = {
  'text-left': 'left',
  'text-right': 'right',
  'text-center': 'center',
  'text-justify': 'justified',
}

const NO_VERTICAL_TEXT_ALIGN_IS_WRITTEN_AS_A_CLASS = null

const readTextAlign = (classes: readonly string[]): TextAlign | null => {
  const horizontal = classes.flatMap((word) => TEXT_ALIGNS[word] ?? [])[0] ?? UNREAD
  return horizontal === null ? null : {horizontal, vertical: NO_VERTICAL_TEXT_ALIGN_IS_WRITTEN_AS_A_CLASS}
}

const readTypography = (styled: readonly Styled[]): Typography => ({
  family: readFamily(styled),
  style: valued(styled, 'fontStyle'),
  postScript: UNREAD,
  weight: readLength(styled, 'fontWeight'),
  size: readLength(styled, 'fontSize'),
  lineHeight: readLength(styled, 'lineHeight'),
  letterSpacing: readLength(styled, 'letterSpacing'),
  italic: readSlant(styled),
  capHeight: UNREAD,
  baseline: UNREAD,
})

const statesTypography = (typography: Typography): boolean =>
  typography.family !== UNREAD ||
  typography.style !== UNREAD ||
  typography.weight !== UNREAD ||
  typography.size !== UNREAD ||
  typography.lineHeight !== UNREAD ||
  typography.letterSpacing !== UNREAD ||
  typography.italic !== UNREAD

const readText = (styles: McpStyles, styled: readonly Styled[]): TextRun | null => {
  const typography = readTypography(styled)
  if (styles.text === null && !statesTypography(typography)) return null
  return {
    content: styles.text,
    case: readTextCase(valued(styled, 'textTransform')),
    align: readTextAlign(styles.classes),
    typography,
  }
}

const readVariables = (styled: readonly Styled[], names: Spelling): Spelling =>
  Object.fromEntries(
    styled.flatMap((one) => {
      const spelled = asTheFileNamesIt(one.token, names)
      return spelled === null ? [] : [[one.property, spelled] as const]
    }),
  )

type SizingAxis = keyof FomSizing

type Claimed = {readonly axes: readonly SizingAxis[]; readonly growth: FomGrowth; readonly firm: boolean}

const HORIZONTAL: readonly SizingAxis[] = ['h']

const VERTICAL: readonly SizingAxis[] = ['v']

const BOTH_AXES: readonly SizingAxis[] = ['h', 'v']

const AXES_OF: Readonly<Record<string, readonly SizingAxis[]>> = {w: HORIZONTAL, h: VERTICAL, size: BOTH_AXES}

const MAIN_OF: Readonly<Record<Axis, SizingAxis>> = {row: 'h', column: 'v'}

const CROSS_OF: Readonly<Record<Axis, SizingAxis>> = {row: 'v', column: 'h'}

const SIZED = /^(?<least>min-)?(?<prefix>w|h|size)-(?<value>full|0|\[(?<held>.+)\])$/u

const HUGGED: Readonly<Record<string, FomGrowth>> = {
  'min-content': 'hug',
  'max-content': 'hug',
  'fit-content': 'hug',
}

const A_LENGTH_FIGMA_DREW = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px)?$/u

const FILLS_THE_MAIN_AXIS: readonly string[] = ['grow', 'flex-[1_0_0]']

const FILLS_THE_CROSS_AXIS = 'self-stretch'

const FILLS: FomGrowth = 'fill'

const IS_FIXED: FomGrowth = 'fixed'

const bracketGrowth = (held: string): FomGrowth | null => {
  const written = held.trim().toLowerCase()
  const hugged = HUGGED[written]
  if (hugged !== undefined) return hugged
  return A_LENGTH_FIGMA_DREW.test(written) ? IS_FIXED : null
}

const sizedClaim = (word: string): readonly Claimed[] => {
  const found = SIZED.exec(word)?.groups
  if (found === undefined) return []
  const axes = AXES_OF[found.prefix ?? '']
  if (axes === undefined) return []
  const value = found.value ?? ''
  if (value === 'full') return [{axes, growth: FILLS, firm: true}]
  const held = found.held
  const growth = held === undefined ? bracketGrowth(value) : bracketGrowth(held)
  if (growth === null) return []
  return found.least === undefined ? [{axes, growth, firm: false}] : [{axes, growth: FILLS, firm: true}]
}

const flexedClaim = (word: string, axis: Axis | null): readonly Claimed[] => {
  if (axis === null) return []
  if (FILLS_THE_MAIN_AXIS.includes(word)) return [{axes: [MAIN_OF[axis]], growth: FILLS, firm: false}]
  return word === FILLS_THE_CROSS_AXIS ? [{axes: [CROSS_OF[axis]], growth: FILLS, firm: false}] : []
}

const claimedOn = (classes: readonly string[], axis: Axis | null): readonly Claimed[] =>
  classes.flatMap((word) => [...sizedClaim(word), ...flexedClaim(word, axis)])

const growthOn = (claimed: readonly Claimed[], axis: SizingAxis): FomGrowth | null => {
  const named = claimed.filter((one) => one.axes.includes(axis))
  const firm = named.find((one) => one.firm)
  return (firm ?? named[0])?.growth ?? UNREAD
}

const readSizing = (classes: readonly string[], axis: Axis | null): FomSizing | null => {
  const claimed = claimedOn(classes, axis)
  const sizing: FomSizing = {h: growthOn(claimed, 'h'), v: growthOn(claimed, 'v')}
  return sizing.h === UNREAD && sizing.v === UNREAD ? null : sizing
}

export const readMcpFacts = (input: {
  readonly styles: McpStyles
  readonly names: Readonly<Record<string, string>>
  readonly within: Axis | null
}): McpFacts => {
  const styled = styledWords(input.styles.classes)
  return {
    clips: readClips(input.styles.classes),
    stroke: readStroke(input.styles.classes, styled, input.names),
    effects: readEffects(styled),
    autoLayout: readAutoLayout(input.styles.classes, styled),
    sizing: readSizing(input.styles.classes, input.within),
    radius: readCorners(styled),
    fills: readPaints(styled, 'fills', input.names),
    text: readText(input.styles, styled),
    variables: readVariables(styled, input.names),
  }
}
