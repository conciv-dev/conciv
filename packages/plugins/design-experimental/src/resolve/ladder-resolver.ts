import {Layer} from 'effect'
import type {Size} from '../model/geometry.js'
import type {Binding} from '../hints/amount.js'
import {readLengthPx} from '../model/length.js'
import type {CssomNode} from '../model/nodes.js'
import type {Relation} from '../hints/amount.js'
import {Resolver} from '../services/resolver.js'
import type {Agreement} from '../model/stated.js'
import type {DesignNaming} from '../model/rung.js'
import {readDeclaredToken} from '../tools/tokens.js'
import {countsWhole, type Unit} from './unit-fit.js'
import {readRoles, type TokenRole} from '../model/roles.js'
import {readUtilityColour} from '../vocabulary/css-harvest.js'
import {lengthFloor, MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import {readPaintAgreement, readPaintTolerance} from '../pairing/paint-agreement.js'
import type {Alpha, NearColour, NearLength, Refused, UnreadSide} from '../hints/refused.js'
import {
  type EscapeDeparture,
  namedByTheDesignAs,
  namedVariable,
  NOTHING_NAMEABLE,
  type TokenRead,
} from '../hints/escape.js'
import {
  type AuthoredForm,
  type DesignValue,
  type Dialect,
  type Resolved,
  type TokenEntry,
  type UtilityEntry,
} from '../model/dialect.js'
import {
  CHANNEL_MAX,
  type ColorValue,
  type Components,
  deltaE2000,
  type Lab,
  readLab,
  statedAlpha,
  writtenColor,
} from '../model/paint.js'

const NO_ROLES = 0

const ONE_COUNT = 1

const NOTHING_READ: TokenRead | null = null

export const PROPOSED_UNIT = '--space'

const RELATION_OF_DESIGN_WORD: Readonly<Record<string, Relation>> = {
  FILL: 'remaining',
  HUG: 'content',
  STRETCH: 'remaining',
  SCALE: 'parent',
  AUTO: 'content',
}

type Nearest = {readonly entry: TokenEntry; readonly off: number}

type Length = {
  readonly px: number
  readonly property: string
  readonly dialect: Dialect
  readonly unit: Unit | null
  readonly element: CssomNode | null
  readonly named: DesignNaming | null
  readonly box: Size | null
}

const readBinding = (named: DesignNaming | null): Binding | null =>
  named === null || named.name.trim() === '' ? null : {rung: named.rung, name: named.name}

const alsoBound = (resolved: Resolved, named: DesignNaming | null): Resolved => {
  const binds = readBinding(named)
  return resolved.tier === 'token' && binds !== null ? {...resolved, binds} : resolved
}

const SPACING: TokenRole = 'spacing'

const COLOUR: TokenRole = 'color'

const namedTokens = (input: Length): readonly TokenEntry[] => {
  const roles = readRoles(input.property)
  return input.dialect.tokens.filter((token) => token.roles.some((role) => roles.includes(role)))
}

const countsSpacing = (property: string): boolean => readRoles(property).includes(SPACING)

type Named = {readonly entry: TokenEntry; readonly off: number}

const colourTokens = (dialect: Dialect): readonly TokenEntry[] =>
  dialect.tokens.filter((token) => token.roles.includes(COLOUR))

const nearestColour = (input: {readonly lab: Lab; readonly dialect: Dialect}): Named | null =>
  colourTokens(input.dialect).reduce<Named | null>((best, entry) => {
    const at = readLab(entry.value)
    if (at === null) return best
    const off = deltaE2000(at, input.lab)
    return best === null || off < best.off ? {entry, off} : best
  }, null)

const COLOUR_DELTA_E = MEASURED_TOLERANCES.color.flatAreaDeltaE2000

const PLAINLY_ANOTHER_COLOUR = 10

export type NearestColour = {readonly token: string; readonly authored: AuthoredForm; readonly deltaE: number}

export const nearestColourToken = (input: {
  readonly value: ColorValue
  readonly dialect: Dialect
}): NearestColour | null => {
  const lab = readLab(input.value)
  if (lab === null) return null
  const nearest = nearestColour({lab, dialect: input.dialect})
  if (nearest === null || nearest.off > PLAINLY_ANOTHER_COLOUR) return null
  const authored = input.dialect.authored(nearest.entry.name)
  return authored === null ? null : {token: nearest.entry.name, authored, deltaE: nearest.off}
}

const namesColour = (input: {
  readonly value: ColorValue
  readonly dialect: Dialect
}): Extract<Resolved, {tier: 'token'}> | null => {
  const nearest = nearestColourToken(input)
  return nearest === null || nearest.deltaE > COLOUR_DELTA_E
    ? null
    : {tier: 'token', token: nearest.token, authored: nearest.authored}
}

const CUSTOM_PROPERTY = '--'

const customProperty = (variable: string): string =>
  variable.startsWith(CUSTOM_PROPERTY) ? variable : `${CUSTOM_PROPERTY}${variable}`

type Bound = {readonly entry: TokenEntry; readonly authored: AuthoredForm}

const namesBoundToken = (input: {readonly variable: string | null; readonly dialect: Dialect}): Bound | null => {
  if (input.variable === null) return null
  const name = customProperty(input.variable.trim())
  const entry = input.dialect.tokens.find((token) => token.name === name && readLab(token.value) !== null)
  if (entry === undefined) return null
  const authored = input.dialect.authored(entry.name)
  return authored === null ? null : {entry, authored}
}

const BOUND_DELTA_E = MEASURED_TOLERANCES.color.boundNotationDeltaE2000

const apartBy = (input: {readonly value: ColorValue; readonly entry: TokenEntry}): number | null => {
  const stated = readLab(input.value)
  const held = readLab(input.entry.value)
  return stated === null || held === null ? null : deltaE2000(held, stated)
}

const statesWhatItNames = (input: {readonly value: ColorValue; readonly bound: Bound}): boolean => {
  const off = apartBy({value: input.value, entry: input.bound.entry})
  return off !== null && off <= BOUND_DELTA_E
}

const sharesAName = (input: {readonly value: ColorValue; readonly bound: Bound}): NearColour | null => {
  const off = apartBy({value: input.value, entry: input.bound.entry})
  return off === null ? null : {token: input.bound.entry.name, deltaE: off}
}

const declaredAt = (input: {readonly element: CssomNode | null; readonly property: string}): TokenRead | null =>
  input.element === null ? NOTHING_READ : readDeclaredToken({node: input.element, property: input.property})

const OPAQUE_ALPHA = 1

const readTransparency = (input: {readonly color: Components; readonly renders: string | null}): Alpha | null => {
  const stated = input.color.a ?? OPAQUE_ALPHA
  const painted = input.renders === null ? null : statedAlpha(input.renders)
  if (stated === OPAQUE_ALPHA && (painted === null || painted === OPAQUE_ALPHA)) return null
  return {design: stated, page: painted}
}

const unreadSide = (input: {readonly color: Components; readonly renders: string | null}): UnreadSide | null => {
  const design = readLab(input.color) === null
  const page = input.renders !== null && readLab(input.renders) === null
  if (design && page) return 'both'
  if (design) return 'design'
  return page ? 'page' : null
}

const colourRefusal = (input: {
  readonly color: Components
  readonly renders: string | null
  readonly dialect: Dialect
  readonly agreement: Agreement
  readonly tolerance: number
  readonly bound: NearColour | null
}): Refused => ({
  reads: 'colour',
  agreement: input.agreement,
  states: writtenColor(input.color),
  renders: input.renders,
  tolerance: input.tolerance,
  bound: input.bound,
  rendered: input.renders === null ? null : nearestColourToken({value: input.renders, dialect: input.dialect}),
  nearest: nearestColourToken({value: writtenColor(input.color), dialect: input.dialect}),
  tokens: colourTokens(input.dialect).length,
  alpha: readTransparency({color: input.color, renders: input.renders}),
  unread: unreadSide({color: input.color, renders: input.renders}),
})

const colourEscape = (input: {
  readonly variable: string | null
  readonly read: TokenRead | null
  readonly departure: EscapeDeparture | null
  readonly refused: Refused
}): Resolved => ({
  tier: 'escape',
  states: namedVariable(input.variable),
  built: input.read === null ? NOTHING_NAMEABLE : {authored: 'token', token: input.read.token},
  read: input.read,
  departure: input.departure,
  refused: input.refused,
})

type Colour = {
  readonly color: Components
  readonly property: string
  readonly renders: string | null
  readonly variable: string | null
  readonly dialect: Dialect
  readonly element: CssomNode | null
}

const resolveColour = (input: Colour): Resolved => {
  const bound = namesBoundToken(input)
  if (bound !== null && statesWhatItNames({value: input.color, bound}))
    return {tier: 'token', token: bound.entry.name, authored: bound.authored}
  return (
    resolveUtility(input) ?? namesColour({value: input.color, dialect: input.dialect}) ?? unnamedColour(input, bound)
  )
}

const unnamedColour = (input: Colour, bound: Bound | null): Resolved => {
  const {property, renders, variable} = input
  const shared = bound === null || variable === null ? null : sharesAName({value: input.color, bound})
  const refusal = (agreement: Agreement, tolerance: number) =>
    colourRefusal({color: input.color, renders, dialect: input.dialect, agreement, tolerance, bound: shared})
  if (renders === null)
    return colourEscape({
      variable,
      read: NOTHING_READ,
      departure: null,
      refused: refusal('unstated', readPaintTolerance({property, variable})),
    })
  const read = declaredAt({element: input.element, property})
  const weighed = readPaintAgreement({design: input.color, page: renders, property, variable})
  const refused = refusal(weighed.agreement, weighed.tolerance)
  if (weighed.agreement !== 'differs') return colourEscape({variable, read, departure: null, refused})
  const suspect = namesColour({value: renders, dialect: input.dialect}) !== null && variable === null
  return colourEscape({variable, read, departure: {renders, suspect: suspect ? 'design' : 'undecided'}, refused})
}

const nearerTo = (px: number) => (best: Nearest | null, entry: TokenEntry) => {
  const at = readLengthPx(entry.value)
  if (at === null) return best
  const off = Math.abs(at - px)
  return best === null || off < best.off ? {entry, off} : best
}

const nearestToken = (input: Length): Nearest | null =>
  namedTokens(input).reduce<Nearest | null>(nearerTo(input.px), null)

const AUTHORED_PX = lengthFloor('declared')

const statesTheSameNumber = (off: number): boolean => off <= AUTHORED_PX

const NO_GAP = 0

const NO_STEPS = 0

const stepOfTheScale = (input: {readonly named: readonly TokenEntry[]; readonly at: number}): number => {
  const steps = input.named.flatMap((entry) => {
    const px = readLengthPx(entry.value)
    if (px === null) return []
    const gap = Math.abs(px - input.at)
    return gap === NO_GAP ? [] : [gap]
  })
  return steps.length === NO_STEPS ? Math.abs(input.at) : Math.min(...steps)
}

const STYLE_PATH = '/'

const NOT_WORD = /[^a-z0-9]+/gu

const spelled = (word: string): string => word.toLowerCase().replaceAll(NOT_WORD, '')

const DASH = '-'

const NEXT = 1

const readLastWord = (token: string): string => spelled(token.slice(token.lastIndexOf(DASH) + NEXT))

const NO_WORDS = 0

const namesWhatTheDesignStyles = (input: Length): Resolved | null => {
  const {named} = input
  if (named === null || named.rung !== 'style') return null
  const words = named.name
    .split(STYLE_PATH)
    .map(spelled)
    .filter((word) => word !== '')
  if (words.length === NO_WORDS) return null
  const roles = readRoles(input.property)
  const entry = input.dialect.tokens.find((token) => {
    const at = readLengthPx(token.value)
    if (at === null || !statesTheSameNumber(Math.abs(at - input.px))) return false
    if (token.roles.length > NO_ROLES && !token.roles.some((role) => roles.includes(role))) return false
    return words.includes(readLastWord(token.name))
  })
  if (entry === undefined) return null
  const authored = input.dialect.authored(entry.name)
  return authored === null ? null : {tier: 'token', token: entry.name, authored}
}

const RADIUS: TokenRole = 'radius'

const ENDLESS_LENGTH = /\binfinity\b/iu

const HALF = 2

const NO_SIDE = 0

const fullyRound = (input: Length): Resolved | null => {
  const {box} = input
  if (box === null || !readRoles(input.property).includes(RADIUS)) return null
  const half = Math.min(box.w, box.h) / HALF
  if (half <= NO_SIDE || input.px < half) return null
  const round = input.dialect.utilities.find(
    (entry) =>
      entry.property === input.property &&
      entry.condition === '' &&
      (ENDLESS_LENGTH.test(entry.value) || (entry.px !== null && entry.px >= input.px)),
  )
  return round === undefined ? null : {tier: 'utility', className: round.className}
}

const resolveToken = (input: Length): Resolved | null => {
  const nearest = nearestToken(input)
  if (nearest === null || !statesTheSameNumber(nearest.off)) return null
  const authored = input.dialect.authored(nearest.entry.name)
  return authored === null ? null : {tier: 'token', token: nearest.entry.name, authored}
}

type Written = {readonly entry: UtilityEntry; readonly off: number}

const colourDistance = (input: Colour) => {
  const lab = readLab(input.color)
  const alpha = Math.round((input.color.a ?? OPAQUE_ALPHA) * CHANNEL_MAX)
  return (entry: UtilityEntry): number | null => {
    if (lab === null || entry.condition !== '') return null
    const paint = readUtilityColour(entry.value, input.dialect.tokens)
    if (paint === null || Math.round(paint.alpha * CHANNEL_MAX) !== alpha) return null
    return deltaE2000(paint.lab, lab)
  }
}

const resolveUtility = (input: Length | Colour): Resolved | null => {
  const distance =
    'color' in input
      ? colourDistance(input)
      : (entry: UtilityEntry) => (entry.px === null ? null : Math.abs(entry.px - input.px))
  const nearest = input.dialect.utilities.reduce<Written | null>((best, entry) => {
    if (entry.property !== input.property) return best
    const off = distance(entry)
    if (off === null) return best
    return best === null || off < best.off ? {entry, off} : best
  }, null)
  if (nearest === null) return null
  const {className} = nearest.entry
  if ('color' in input)
    return nearest.off <= COLOUR_DELTA_E
      ? {tier: 'utility', className, color: writtenColor(input.color), deltaE: nearest.off}
      : null
  return statesTheSameNumber(nearest.off) ? {tier: 'utility', className} : null
}

const resolveScale = (input: Length): Resolved | null => {
  if (!countsSpacing(input.property)) return null
  const {scale} = input.dialect
  if (scale === null) return null
  const multiple = countsWhole({spacing: input.px, base: scale.px})
  return multiple === null ? null : {tier: 'unit', multiple, declaration: {name: scale.name, value: scale.value}}
}

const resolveMultiple = (input: Length): Resolved | null => {
  if (!countsSpacing(input.property)) return null
  const {unit} = input
  if (unit === null) return null
  const counts = countsWhole({spacing: input.px, base: unit.base})
  return counts === null || counts < ONE_COUNT
    ? null
    : {tier: 'fitted', fittedBase: unit.base, counts, scale: input.dialect.scale}
}

const nearestLength = (input: Length): NearLength | null => {
  const nearest = nearestToken(input)
  if (nearest === null) return null
  const px = readLengthPx(nearest.entry.value)
  return px === null ? null : {token: nearest.entry.name, px, off: nearest.off}
}

const stepBeside = (input: Length, nearest: NearLength | null): number | null =>
  nearest === null ? null : stepOfTheScale({named: namedTokens(input), at: nearest.px})

const countedBase = (input: Length): number | null =>
  input.unit !== null && countsSpacing(input.property) ? input.unit.base : null

const refusedLength = (input: Length): Refused => {
  const nearest = nearestLength(input)
  return {
    reads: 'length',
    px: input.px,
    roles: readRoles(input.property),
    named: [...new Set(namedTokens(input).map((entry) => entry.name))],
    nearest,
    step: stepBeside(input, nearest),
    base: countedBase(input),
  }
}

const refusesTheLength = (input: Length): Extract<Resolved, {readonly tier: 'escape'}> => {
  const read = declaredAt(input)
  return {
    tier: 'escape',
    states: NOTHING_NAMEABLE,
    built: read === null ? NOTHING_NAMEABLE : {authored: 'token', token: read.token},
    read,
    departure: null,
    refused: refusedLength(input),
  }
}

const resolveLength = (input: Length): Resolved => {
  const byTheProject =
    resolveToken(input) ??
    resolveUtility(input) ??
    namesWhatTheDesignStyles(input) ??
    fullyRound(input) ??
    resolveScale(input) ??
    resolveMultiple(input)
  if (byTheProject !== null) return alsoBound(byTheProject, input.named)
  const refused = refusesTheLength(input)
  const binds = readBinding(input.named)
  return binds === null ? refused : {tier: 'bound', binds, refused: refused.refused}
}

const resolveWord = (input: {
  readonly text: string
  readonly property: string
  readonly dialect: Dialect
  readonly unit: Unit | null
  readonly element: CssomNode | null
  readonly named: DesignNaming | null
  readonly box: Size | null
}): Resolved => {
  const spoken = input.text.trim()
  const relation = RELATION_OF_DESIGN_WORD[spoken.toUpperCase()]
  if (relation !== undefined) return {tier: 'intrinsic', value: relation}
  const px = readLengthPx(spoken) ?? (spoken !== '' && Number.isFinite(Number(spoken)) ? Number(spoken) : null)
  if (px !== null)
    return resolveLength({
      px,
      property: input.property,
      dialect: input.dialect,
      unit: input.unit,
      element: input.element,
      named: input.named,
      box: input.box,
    })
  return {
    tier: 'escape',
    states: namedByTheDesignAs(input.named),
    built: NOTHING_NAMEABLE,
    read: NOTHING_READ,
    departure: null,
    refused: {reads: 'word', said: spoken},
  }
}

const resolveValue = (input: {
  readonly value: DesignValue
  readonly dialect: Dialect
  readonly unit: Unit | null
  readonly element: CssomNode | null
  readonly named?: DesignNaming | null
  readonly box?: Size | null
}): Resolved => {
  const {value, dialect, unit, element} = input
  const named = input.named ?? null
  const box = input.box ?? null
  if ('px' in value) return resolveLength({px: value.px, property: value.property, dialect, unit, element, named, box})
  if ('color' in value)
    return alsoBound(
      resolveColour({
        color: value.color,
        property: value.property,
        renders: value.renders,
        variable: value.variable,
        dialect,
        element,
      }),
      named,
    )
  return resolveWord({text: value.text, property: value.property, dialect, unit, element, named, box})
}

export const ladderResolver: Resolver = {resolve: resolveValue}

export const ladderResolverLayer = Layer.succeed(Resolver)(ladderResolver)
