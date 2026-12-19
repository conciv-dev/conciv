import {Layer} from 'effect'
import type {Relation} from '../hints/amount.js'
import type {Dialect, Resolved, TokenEntry} from '../model/dialect.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import {Resolver} from '../services/resolver.js'
import {readLengthPx} from '../vocabulary/project-vocabulary.js'

const NO_LENGTH = 0

const RELATION_OF_DESIGN_WORD: Readonly<Record<string, Relation>> = {
  FILL: 'remaining',
  HUG: 'content',
  STRETCH: 'remaining',
  SCALE: 'parent',
  AUTO: 'content',
}

type Nearest = {readonly entry: TokenEntry; readonly off: number}

const nearerTo = (px: number) => (best: Nearest | null, entry: TokenEntry) => {
  const at = readLengthPx(entry.value)
  if (at === null) return best
  const off = Math.abs(at - px)
  return best === null || off < best.off ? {entry, off} : best
}

const resolveLength = (input: {
  readonly px: number
  readonly property: string
  readonly dialect: Dialect
}): Resolved => {
  const nearest = input.dialect.tokens.reduce<Nearest | null>(nearerTo(input.px), null)
  if (nearest === null)
    return {
      tier: 'escape',
      px: input.px,
      why: `the project names no spacing token, so ${input.property} has none to use`,
    }
  if (nearest.off > MEASURED_TOLERANCES.lengthPx)
    return {
      tier: 'escape',
      px: input.px,
      why: `${input.px}px for ${input.property} is ${nearest.off}px off ${nearest.entry.name}, the nearest token the project has`,
    }
  const authored = input.dialect.authored(nearest.entry.name)
  if (authored === null)
    return {
      tier: 'escape',
      px: input.px,
      why: `the project has ${nearest.entry.name} for ${input.property} but no authored form for it`,
    }
  return {tier: 'token', token: nearest.entry.name, authored}
}

const resolveWord = (input: {
  readonly text: string
  readonly property: string
  readonly dialect: Dialect
}): Resolved => {
  const spoken = input.text.trim()
  const relation = RELATION_OF_DESIGN_WORD[spoken.toUpperCase()]
  if (relation !== undefined) return {tier: 'intrinsic', value: relation}
  const px = readLengthPx(spoken) ?? (spoken !== '' && Number.isFinite(Number(spoken)) ? Number(spoken) : null)
  if (px !== null) return resolveLength({px, property: input.property, dialect: input.dialect})
  return {
    tier: 'escape',
    px: NO_LENGTH,
    why: `the design gave ${input.property} as "${spoken}", which names neither a relation nor a length`,
  }
}

export const ladderResolver: Resolver = {
  resolve: ({value, dialect}) =>
    'px' in value
      ? resolveLength({px: value.px, property: value.property, dialect})
      : resolveWord({text: value.text, property: value.property, dialect}),
}

export const ladderResolverLayer = Layer.succeed(Resolver)(ladderResolver)
