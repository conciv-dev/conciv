import {Layer} from 'effect'
import {sayRung} from '../model/naming.js'
import type {Size} from '../model/geometry.js'
import type {Binding} from '../hints/amount.js'
import {readLengthPx} from '../model/length.js'
import type {CssomNode} from '../model/nodes.js'
import type {Relation} from '../hints/amount.js'
import {Resolver} from '../services/resolver.js'
import type {DesignNaming} from '../model/rung.js'
import {readDeclaredToken} from '../tools/tokens.js'
import {countsWhole, type Unit} from './unit-fit.js'
import {readUtilityColour} from '../vocabulary/css-harvest.js'
import {readPaintAgreement} from '../pairing/paint-agreement.js'
import {lengthFloor, MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import {
  type EscapeDeparture,
  namedByTheDesignAs,
  namedVariable,
  NOTHING_NAMEABLE,
  type TokenRead,
} from '../hints/escape.js'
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
import {
  type AuthoredForm,
  type DesignValue,
  type Dialect,
  readRoles,
  type Resolved,
  type TokenEntry,
  type TokenRole,
  type UtilityEntry,
} from '../model/dialect.js'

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

const UNBOUND_COLOUR = ''

const DELTA_E_PLACES = 1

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

const sharesAName = (input: {readonly value: ColorValue; readonly bound: Bound; readonly variable: string}): string => {
  const off = apartBy({value: input.value, entry: input.bound.entry})
  const apart = off === null ? 'a colour it cannot read' : `${off.toFixed(DELTA_E_PLACES)} delta E apart`
  return `the design binds ${input.variable} and the project names ${input.bound.entry.name}, so both sides name one token and state ${apart} for it; `
}

const boundFloor = (input: {
  readonly property: string
  readonly variable: string | null
  readonly shared: string
}): string => {
  const {variable, property, shared} = input
  if (variable === null) return UNBOUND_COLOUR
  return `${shared}the design binds ${property} to a variable, so the two were compared at ${BOUND_DELTA_E} delta E rather than ${COLOUR_DELTA_E} and they are apart by more than one notation of one token; `
}

const NO_COLOUR_TOKENS = 0

const whatItWouldTake = (input: {readonly written: string; readonly dialect: Dialect}): string => {
  const {written, dialect} = input
  const theme = `a color token of ${written} the theme does not name yet`
  const adds = `so the step that states ${written} here is ${theme}`
  if (colourTokens(dialect).length === NO_COLOUR_TOKENS) return `the project names no color tokens at all, ${adds}`
  const lab = readLab(written)
  const nearest = lab === null ? null : nearestColour({lab, dialect})
  const missing = `the project names no color token within ${COLOUR_DELTA_E} delta E of ${written}`
  if (nearest === null) return `${missing}, ${adds}`
  if (nearest.off > PLAINLY_ANOTHER_COLOUR)
    return `${missing}, and none within the ${PLAINLY_ANOTHER_COLOUR} delta E beyond which two colours are not one colour to a reader, ${adds}`
  const named = `${missing}, the nearest it names being ${nearest.entry.name} at ${nearest.off.toFixed(DELTA_E_PLACES)} delta E`
  return nearest.off > BOUND_DELTA_E
    ? `${named}, ${adds}`
    : `${named}, so there are two steps that close it: ${theme}, or the design taking ${nearest.entry.name}, which sits within one notation of ${written} and renames the value rather than repainting it`
}

const declaredAt = (input: {readonly element: CssomNode | null; readonly property: string}): TokenRead | null =>
  input.element === null ? NOTHING_READ : readDeclaredToken({node: input.element, property: input.property})

const builtFrom = (read: TokenRead | null): string =>
  read === null
    ? ''
    : `, and the page builds ${read.property} at this element from ${read.token}, declared ${read.declared}`

const OPAQUE_ALPHA = 1

const NOTHING_ASIDE = ''

const transparencyAside = (input: {readonly color: Components; readonly renders: string}): string => {
  const stated = input.color.a ?? OPAQUE_ALPHA
  const painted = statedAlpha(input.renders)
  if (stated === OPAQUE_ALPHA && (painted === null || painted === OPAQUE_ALPHA)) return NOTHING_ASIDE
  const page = painted === null ? 'an alpha it could not read' : `an alpha of ${painted}`
  return `the design states an alpha of ${stated} and the page ${page}, and the two were weighed on lightness, chroma and hue alone, so nothing here rules a difference in transparency in or out; `
}

const unreadSide = (input: {readonly color: Components; readonly renders: string}): string => {
  const design = readLab(input.color) === null
  const page = readLab(input.renders) === null
  if (design && page)
    return 'neither the colour the design states nor the colour the page renders could be read as a colour'
  return design
    ? 'the colour the design states could not be read as a colour'
    : 'the colour the page renders could not be read as a colour'
}

const onlyResembles = (input: {readonly read: TokenRead | null; readonly property: string}): string =>
  input.read === null
    ? `, which is a resemblance between two values and not a reading of how the page states ${input.property}, since no declaration at this element names a token for it`
    : NOTHING_ASIDE

const colourEscape = (input: {
  readonly variable: string | null
  readonly read: TokenRead | null
  readonly departure: EscapeDeparture | null
  readonly why: string
}): Resolved => ({
  tier: 'escape',
  states: namedVariable(input.variable),
  built: input.read === null ? NOTHING_NAMEABLE : {authored: 'token', token: input.read.token},
  read: input.read,
  departure: input.departure,
  why: input.why,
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
  const shared =
    bound === null || variable === null ? UNBOUND_COLOUR : sharesAName({value: input.color, bound, variable})
  const unread = boundFloor({property, variable, shared})
  const written = writtenColor(input.color)
  const needed = whatItWouldTake({written, dialect: input.dialect})
  if (renders === null)
    return colourEscape({
      variable,
      read: NOTHING_READ,
      departure: null,
      why: `${unread}the design states ${written} for ${property} and the page was not read for ${property}, so neither a departure nor an agreement is established here; ${needed}`,
    })
  const read = declaredAt({element: input.element, property})
  const sides = `${transparencyAside({color: input.color, renders})}the design states ${written} for ${property} and the page renders ${renders}`
  const weighed = readPaintAgreement({design: input.color, page: renders, property, variable})
  if (weighed.agreement === 'unstated')
    return colourEscape({
      variable,
      read,
      departure: null,
      why: `${shared}${sides}, and ${unreadSide({color: input.color, renders})}, so neither a departure nor an agreement is established here${builtFrom(read)}`,
    })
  if (weighed.agreement === 'agrees')
    return colourEscape({
      variable,
      read,
      departure: null,
      why: `${shared}${sides}, which is the same colour within the ${weighed.tolerance} delta E the two were compared at; ${needed}, so the two agree and nothing departs here${builtFrom(read)}`,
    })
  const rendered = namesColour({value: renders, dialect: input.dialect})
  if (rendered !== null && variable === null)
    return colourEscape({
      variable,
      read,
      departure: {renders, suspect: 'design'},
      why: `${unread}${sides}, a colour the project names ${rendered.token} for${onlyResembles({read, property})}; ${needed}, and the design states ${written} through no variable of its own while the theme does name the colour the page renders, so the design is the side more likely wrong${builtFrom(read)}`,
    })
  if (rendered !== null)
    return colourEscape({
      variable,
      read,
      departure: {renders, suspect: 'undecided'},
      why: `${unread}${sides}, a colour the project names ${rendered.token} for${onlyResembles({read, property})}; ${needed}, and the design states ${written} through a variable of its own, so which of them is wrong is not established here${builtFrom(read)}`,
    })
  return colourEscape({
    variable,
    read,
    departure: {renders, suspect: 'undecided'},
    why: `${unread}${sides}, which the project names no color token for either; ${needed}, so the two depart and which of them is wrong is not established here${builtFrom(read)}`,
  })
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

const namesANearness = (input: {readonly length: Length; readonly nearest: Nearest}): boolean => {
  const at = readLengthPx(input.nearest.entry.value)
  if (at === null) return false
  return input.nearest.off <= stepOfTheScale({named: namedTokens(input.length), at})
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

const UNNAMED_ROLE = 'matching'

const roleWord = (input: Length): string => {
  const roles = readRoles(input.property)
  return roles.length === NO_ROLES ? UNNAMED_ROLE : roles.join(' or ')
}

const NO_NAMED_TOKENS = 0

const NAMED_EXAMPLES = 3

const sayTokens = (named: readonly TokenEntry[]): string => {
  const names = [...new Set(named.map((entry) => entry.name))]
  const shown = names.slice(NO_NAMED_TOKENS, NAMED_EXAMPLES)
  const rest = names.length - shown.length
  return rest > NO_NAMED_TOKENS ? `${shown.join(', ')} and ${rest} more` : shown.join(', ')
}

const whyNoAmount = (input: Length): string => {
  const counted = countsSpacing(input.property)
  const {unit} = input
  if (unit !== null && counted)
    return `the design states ${input.property} as no whole multiple of the ${unit.base}px base its own spacings fit, so no count of that base names it`
  const nearest = nearestToken(input)
  const named = namedTokens(input)
  if (nearest !== null && namesANearness({length: input, nearest}))
    return `the design states ${input.property} off ${nearest.entry.name}, the nearest token the project has, so no token of the project names it`
  if (nearest !== null)
    return `the project names ${roleWord(input)} with ${sayTokens(named)}, the nearest of them further from the ${input.px}px the design states than one step of the scale it belongs to, so no token of the project names it`
  if (named.length > NO_NAMED_TOKENS)
    return `the project names ${roleWord(input)} with ${sayTokens(named)}, none of which states a length, so no token of the project states a number ${input.property} could take`
  const unproposed = counted ? ' and the design has no unit worth proposing' : ''
  return `the project names no ${roleWord(input)} token${unproposed}, so ${input.property} has none to use`
}

const refusesTheLength = (input: Length): Extract<Resolved, {readonly tier: 'escape'}> => {
  const read = declaredAt(input)
  const {named} = input
  const binding = named === null ? '' : `, and ${sayRung(named)}`
  return {
    tier: 'escape',
    states: NOTHING_NAMEABLE,
    built: read === null ? NOTHING_NAMEABLE : {authored: 'token', token: read.token},
    read,
    departure: null,
    why: `${whyNoAmount(input)}${binding}${builtFrom(read)}`,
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
  return binds === null ? refused : {tier: 'bound', binds, why: refused.why}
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
  const named = input.named
  const binding = named === null ? '' : `, and ${sayRung(named)}`
  return {
    tier: 'escape',
    states: namedByTheDesignAs(named),
    built: NOTHING_NAMEABLE,
    read: NOTHING_READ,
    departure: null,
    why: `the design gave ${input.property} as "${spoken}", which names neither a relation nor a length${binding}`,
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
