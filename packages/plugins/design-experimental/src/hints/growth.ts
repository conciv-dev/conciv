import {z} from 'zod'
import type {Declaration} from '../model/declaration.js'
import type {CssomNode} from '../model/nodes.js'
import {RefSchema} from '../model/ref.js'
import {AuthoredSchema, NOTHING_NAMEABLE, type Authored} from './escape.js'
import type {SizeAxis} from './reach.js'

const GROWTHS = ['fill', 'hug', 'fixed'] as const

const GrowthWordSchema = z.enum(GROWTHS)

export type GrowthWord = z.infer<typeof GrowthWordSchema>

const growthFields = z.strictObject({
  kind: z.literal('growth'),
  target: RefSchema,
  design: RefSchema,
  axis: z.enum(['width', 'height']),
  states: GrowthWordSchema,
  builds: GrowthWordSchema,
  discriminates: z.boolean(),
  authored: AuthoredSchema,
  why: z.string().trim().min(1),
})

const arrivesDifferently = (growth: {readonly states: GrowthWord; readonly builds: GrowthWord}) =>
  growth.states !== growth.builds

export const GrowthSchema = growthFields.refine(
  arrivesDifferently,
  'a growth names the way each side arrives at one axis, and two sides that arrive the same way depart nowhere; two fixed lengths are a length the size kind compares',
)

export type Growth = z.infer<typeof GrowthSchema>

export const GROWTH_WORDS: readonly GrowthWord[] = GROWTHS

const PINNED_AT_THE_NODE: GrowthWord = 'fixed'

export const sayGrowth = (input: {
  readonly axis: SizeAxis
  readonly states: GrowthWord
  readonly builds: GrowthWord
  readonly discriminates: boolean
}): string => {
  const arrive = `the design states a ${input.axis} that ${saysGrowth[input.states]} and the page states a ${input.axis} that ${saysGrowth[input.builds]}, so the two arrive at that ${input.axis} differently and a length compared at one width would not say so`
  if (!input.discriminates)
    return `${arrive}; the length the design fixes is the length its parent's layout leaves a ${input.axis} that ${saysGrowth[input.builds]}, so at the width this design was drawn at the two state the same pixels and this reading tells them apart nowhere: it is reported and is no departure, and nothing here asks a page to transcribe that length onto a child of a parent already that long`
  return input.states === PINNED_AT_THE_NODE
    ? `${arrive}; a length fixed at the node is one no page can be told to reproduce without transcribing it, so this reports the difference and hands over no instruction to fix the length: what the page changes is the padding, the gaps or the children that length is a sum of, and each of those terms is read at the node it is written on rather than here, as a departure of its own where it differs, so this reading names none of them and a term no departure names was read as differing nowhere`
    : arrive
}

export const saysGrowth: Readonly<Record<GrowthWord, string>> = {
  fill: 'fills what its parent leaves it',
  hug: 'is as big as what it holds',
  fixed: 'is a length fixed at the node itself',
}

const PROPERTIES_OF_AXIS: Readonly<Record<SizeAxis, readonly string[]>> = {
  width: ['width', 'inline-size'],
  height: ['height', 'block-size'],
}

const FILLS: readonly string[] = ['100%', 'stretch', 'fill-available', '-webkit-fill-available', 'available']

const HUGS: readonly string[] = ['fit-content', 'min-content', 'max-content']

const LENGTH = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|pt|pc|in|cm|mm|q)$/iu

const COUNTS_A_TOKEN = /^calc\(\s*var\(\s*--[\w-]+\s*\)\s*\*\s*-?(?:\d+(?:\.\d+)?|\.\d+)\s*\)$/u

const SINGLE_CLASS = /^\.((?:\\.|[^\s,>+~\\])+)$/u

const ESCAPED = /\\(.)/gu

const readWord = (value: string): GrowthWord | null => {
  const written = value.trim().toLowerCase()
  if (FILLS.includes(written)) return 'fill'
  if (HUGS.includes(written)) return 'hug'
  return LENGTH.test(written) || COUNTS_A_TOKEN.test(written) ? 'fixed' : null
}

const insistedOn = (declaration: Declaration): boolean => declaration.important === true

const outranks = (one: Declaration, other: Declaration): boolean => {
  if (insistedOn(one) !== insistedOn(other)) return insistedOn(one)
  const [ids, classes, types] = one.specificity
  const [theirIds, theirClasses, theirTypes] = other.specificity
  if (ids !== theirIds) return ids > theirIds
  if (classes !== theirClasses) return classes > theirClasses
  if (types !== theirTypes) return types > theirTypes
  return one.order >= other.order
}

const authoredBy = (declaration: Declaration): Authored => {
  const named = SINGLE_CLASS.exec(declaration.selector?.trim() ?? '')?.[1]
  return named === undefined ? NOTHING_NAMEABLE : {authored: 'utility', utility: named.replaceAll(ESCAPED, '$1')}
}

export type Built = {readonly growth: GrowthWord; readonly authored: Authored}

export type Unrecognised = {readonly unrecognised: string; readonly authored: Authored}

export type StatedGrowth = Built | Unrecognised

export const statesAGrowthWord = (stated: StatedGrowth): stated is Built => 'growth' in stated

export const readStatedGrowth = (input: {
  readonly style: CssomNode | null
  readonly axis: SizeAxis
}): StatedGrowth | null => {
  const properties = PROPERTIES_OF_AXIS[input.axis]
  const stated = (input.style?.declarations ?? []).filter((declaration) => properties.includes(declaration.property))
  const won = stated.reduce<Declaration | null>(
    (held, declaration) => (held === null || outranks(declaration, held) ? declaration : held),
    null,
  )
  if (won === null) return null
  const authored = authoredBy(won)
  const growth = readWord(won.value)
  return growth === null ? {unrecognised: won.value.trim(), authored} : {growth, authored}
}

export const readBuiltGrowth = (input: {readonly style: CssomNode | null; readonly axis: SizeAxis}): Built | null => {
  const stated = readStatedGrowth(input)
  return stated === null || !statesAGrowthWord(stated) ? null : stated
}
