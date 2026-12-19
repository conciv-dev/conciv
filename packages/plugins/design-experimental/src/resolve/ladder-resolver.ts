import {Layer} from 'effect'
import type {Relation} from '../hints/amount.js'
import type {Dialect, Resolved, TokenEntry} from '../model/dialect.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import {Resolver} from '../services/resolver.js'
import {readLengthPx} from '../vocabulary/project-vocabulary.js'
import {countsWhole, type Unit} from './unit-fit.js'

const NO_LENGTH = 0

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

const nearerTo = (px: number) => (best: Nearest | null, entry: TokenEntry) => {
  const at = readLengthPx(entry.value)
  if (at === null) return best
  const off = Math.abs(at - px)
  return best === null || off < best.off ? {entry, off} : best
}

const resolveToken = (input: Length): Resolved | null => {
  const nearest = input.dialect.tokens.reduce<Nearest | null>(nearerTo(input.px), null)
  if (nearest === null || nearest.off > MEASURED_TOLERANCES.lengthPx) return null
  const authored = input.dialect.authored(nearest.entry.name)
  return authored === null ? null : {tier: 'token', token: nearest.entry.name, authored}
}

const resolveMultiple = (input: Length): Resolved | null => {
  const {unit} = input
  if (unit === null) return null
  const multiple = countsWhole({spacing: input.px, base: unit.base})
  return multiple === null
    ? null
    : {tier: 'unit', multiple, declaration: {name: PROPOSED_UNIT, value: `${unit.base}px`}}
}

const whyNoAmount = (input: Length): string => {
  if (input.unit !== null)
    return `${input.px}px for ${input.property} is no whole multiple of the ${input.unit.base}px unit the design is built on`
  if (input.dialect.tokens.length === NO_LENGTH)
    return `the project names no spacing token and the design has no unit worth proposing, so ${input.property} has none to use`
  const nearest = input.dialect.tokens.reduce<Nearest | null>(nearerTo(input.px), null)
  return nearest === null
    ? `the project names no spacing token, so ${input.property} has none to use`
    : `${input.px}px for ${input.property} is ${nearest.off}px off ${nearest.entry.name}, the nearest token the project has`
}

const resolveLength = (input: Length): Resolved =>
  resolveToken(input) ?? resolveMultiple(input) ?? {tier: 'escape', px: input.px, why: whyNoAmount(input)}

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
    why: `the design gave ${input.property} as "${spoken}", which names neither a relation nor a length`,
  }
}

export const ladderResolver: Resolver = {
  resolve: ({value, dialect, unit}) =>
    'px' in value
      ? resolveLength({px: value.px, property: value.property, dialect, unit})
      : resolveWord({text: value.text, property: value.property, dialect, unit}),
}

export const ladderResolverLayer = Layer.succeed(Resolver)(ladderResolver)
