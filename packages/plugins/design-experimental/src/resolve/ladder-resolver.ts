import {Layer} from 'effect'
import {deltaE2000, readLab, writtenColor, type ColorValue, type Lab} from '../check/color-scorer.js'
import type {Components} from '../model/paint.js'
import type {Relation} from '../hints/amount.js'
import type {
  AuthoredForm,
  Dialect,
  DesignValue,
  Resolved,
  TokenEntry,
  TokenRole,
  UtilityEntry,
} from '../model/dialect.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import {Resolver} from '../services/resolver.js'
import {readLengthPx, readRoles} from '../vocabulary/css-harvest.js'
import {countsWhole, type Unit} from './unit-fit.js'

const NO_LENGTH = 0

const NO_ROLES = 0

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
}

const SPACING: TokenRole = 'spacing'

const COLOUR: TokenRole = 'color'

const namedTokens = (input: Length): readonly TokenEntry[] => {
  const roles = readRoles(input.property)
  return input.dialect.tokens.filter((token) => token.roles.some((role) => roles.includes(role)))
}

const countsSpacing = (property: string): boolean => readRoles(property).includes(SPACING)

type Named = {readonly entry: TokenEntry; readonly off: number}

const nearestColour = (input: {readonly lab: Lab; readonly dialect: Dialect}): Named | null =>
  input.dialect.tokens
    .filter((token) => token.roles.includes(COLOUR))
    .reduce<Named | null>((best, entry) => {
      const at = readLab(entry.value)
      if (at === null) return best
      const off = deltaE2000(at, input.lab)
      return best === null || off < best.off ? {entry, off} : best
    }, null)

const COLOUR_DELTA_E = MEASURED_TOLERANCES.color.flatAreaDeltaE2000

type Naming = {readonly token: string; readonly authored: AuthoredForm}

const namesColour = (input: {readonly value: ColorValue; readonly dialect: Dialect}): Naming | null => {
  const lab = readLab(input.value)
  if (lab === null) return null
  const nearest = nearestColour({lab, dialect: input.dialect})
  if (nearest === null || nearest.off > COLOUR_DELTA_E) return null
  const authored = input.dialect.authored(nearest.entry.name)
  return authored === null ? null : {token: nearest.entry.name, authored}
}

const namesVariable = (input: {readonly bound: string; readonly dialect: Dialect}): Naming | null => {
  const entry = input.dialect.tokens.find(
    (token) => token.name === input.bound && token.roles.includes(COLOUR) && readLab(token.value) !== null,
  )
  if (entry === undefined) return null
  const authored = input.dialect.authored(entry.name)
  return authored === null ? null : {token: entry.name, authored}
}

const UNREAD_BINDING = ''

const unreadBinding = (input: {
  readonly property: string
  readonly variable: string | null
  readonly bound: string | null
}): string => {
  const {variable, bound, property} = input
  if (variable === null) return UNREAD_BINDING
  const looked = bound === null ? 'that binding states an identifier and no variable name' : `it would be ${bound}`
  return `the design binds ${property} to the Figma variable ${variable} and this project names no color token for it, because ${looked}, so the binding settled nothing and the two colours were compared by distance instead; `
}

const resolveColour = (input: {
  readonly color: Components
  readonly property: string
  readonly renders: string | null
  readonly variable: string | null
  readonly bound: string | null
  readonly dialect: Dialect
}): Resolved => {
  const {property, renders, variable, bound} = input
  const named = bound === null ? null : namesVariable({bound, dialect: input.dialect})
  if (named !== null) return {tier: 'token', token: named.token, authored: named.authored}
  const unread = unreadBinding({property, variable, bound})
  const stated = namesColour({value: input.color, dialect: input.dialect})
  if (stated !== null) return {tier: 'token', token: stated.token, authored: stated.authored}
  const written = writtenColor(input.color)
  if (renders === null)
    return {
      tier: 'escape',
      px: NO_LENGTH,
      departure: null,
      why: `${unread}the design states ${written} for ${property} and the page was not read for ${property}, so neither a departure nor an agreement is established here`,
    }
  const rendered = namesColour({value: renders, dialect: input.dialect})
  if (rendered !== null)
    return {
      tier: 'escape',
      px: NO_LENGTH,
      departure: {renders, suspect: 'design'},
      why: `${unread}the design states ${written} for ${property} and the page renders ${renders}, which the project names ${rendered.token}; the project names no color token within ${COLOUR_DELTA_E} delta E of ${written}, so the design states a colour this project cannot express while the page states one it can, and the design is the side more likely wrong: leave ${property} on ${rendered.token} until the design is checked`,
    }
  return {
    tier: 'escape',
    px: NO_LENGTH,
    departure: {renders, suspect: 'undecided'},
    why: `${unread}the design states ${written} for ${property} and the page renders ${renders}, and the project names no color token within ${COLOUR_DELTA_E} delta E of either, so the two depart and which of them is wrong is not established here`,
  }
}

const nearerTo = (px: number) => (best: Nearest | null, entry: TokenEntry) => {
  const at = readLengthPx(entry.value)
  if (at === null) return best
  const off = Math.abs(at - px)
  return best === null || off < best.off ? {entry, off} : best
}

const nearestToken = (input: Length): Nearest | null =>
  namedTokens(input).reduce<Nearest | null>(nearerTo(input.px), null)

const resolveToken = (input: Length): Resolved | null => {
  const nearest = nearestToken(input)
  if (nearest === null || nearest.off > MEASURED_TOLERANCES.lengthPx) return null
  const authored = input.dialect.authored(nearest.entry.name)
  return authored === null ? null : {tier: 'token', token: nearest.entry.name, authored}
}

type Written = {readonly entry: UtilityEntry; readonly off: number}

const resolveUtility = (input: Length): Resolved | null => {
  const nearest = input.dialect.utilities.reduce<Written | null>((best, entry) => {
    if (entry.property !== input.property || entry.px === null) return best
    const off = Math.abs(entry.px - input.px)
    return best === null || off < best.off ? {entry, off} : best
  }, null)
  if (nearest === null || nearest.off > MEASURED_TOLERANCES.lengthPx) return null
  return {tier: 'utility', className: nearest.entry.className}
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
  const multiple = countsWhole({spacing: input.px, base: unit.base})
  return multiple === null
    ? null
    : {tier: 'unit', multiple, declaration: {name: PROPOSED_UNIT, value: `${unit.base}px`}}
}

const UNNAMED_ROLE = 'matching'

const roleWord = (input: Length): string => {
  const roles = readRoles(input.property)
  return roles.length === NO_ROLES ? UNNAMED_ROLE : roles.join(' or ')
}

const whyNoAmount = (input: Length): string => {
  const counted = countsSpacing(input.property)
  if (input.unit !== null && counted)
    return `${input.px}px for ${input.property} is no whole multiple of the ${input.unit.base}px unit the design is built on`
  const nearest = nearestToken(input)
  if (nearest !== null)
    return `${input.px}px for ${input.property} is ${nearest.off}px off ${nearest.entry.name}, the nearest token the project has`
  const unproposed = counted ? ' and the design has no unit worth proposing' : ''
  return `the project names no ${roleWord(input)} token${unproposed}, so ${input.property} has none to use`
}

const resolveLength = (input: Length): Resolved =>
  resolveToken(input) ??
  resolveUtility(input) ??
  resolveScale(input) ??
  resolveMultiple(input) ?? {tier: 'escape', px: input.px, departure: null, why: whyNoAmount(input)}

const resolveWord = (input: {
  readonly text: string
  readonly property: string
  readonly dialect: Dialect
  readonly unit: Unit | null
}): Resolved => {
  const spoken = input.text.trim()
  const relation = RELATION_OF_DESIGN_WORD[spoken.toUpperCase()]
  if (relation !== undefined) return {tier: 'intrinsic', value: relation}
  const px = readLengthPx(spoken) ?? (spoken !== '' && Number.isFinite(Number(spoken)) ? Number(spoken) : null)
  if (px !== null) return resolveLength({px, property: input.property, dialect: input.dialect, unit: input.unit})
  return {
    tier: 'escape',
    px: NO_LENGTH,
    departure: null,
    why: `the design gave ${input.property} as "${spoken}", which names neither a relation nor a length`,
  }
}

const resolveValue = (input: {
  readonly value: DesignValue
  readonly dialect: Dialect
  readonly unit: Unit | null
}): Resolved => {
  const {value, dialect, unit} = input
  if ('px' in value) return resolveLength({px: value.px, property: value.property, dialect, unit})
  if ('color' in value)
    return resolveColour({
      color: value.color,
      property: value.property,
      renders: value.renders,
      variable: value.variable,
      bound: value.bound,
      dialect,
    })
  return resolveWord({text: value.text, property: value.property, dialect, unit})
}

export const ladderResolver: Resolver = {resolve: resolveValue}

export const ladderResolverLayer = Layer.succeed(Resolver)(ladderResolver)
