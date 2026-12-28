import {z} from 'zod'

export const FONT_FAMILY = 'font-family'

const STYLE_SUFFIX = ':'

const QUOTES = /["']/gu

const SPACES = /\s+/gu

const DEFERS_TO_THE_SYSTEM: readonly string[] = [
  '-apple-system',
  'blinkmacsystemfont',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'ui-rounded',
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
  'math',
  'emoji',
  'fangsong',
  'inherit',
  'initial',
  'revert',
  'revert-layer',
  'unset',
]

export const DrawnSchema = z.discriminatedUnion('drew', [
  z.strictObject({
    drew: z.literal('family'),
    family: z.string().min(1),
    absent: z.array(z.string().min(1)).readonly(),
  }),
  z.strictObject({drew: z.literal('deferred'), to: z.string().min(1), absent: z.array(z.string().min(1)).readonly()}),
  z.strictObject({drew: z.literal('default'), absent: z.array(z.string().min(1)).readonly()}),
  z.strictObject({drew: z.literal('unread'), why: z.string().min(1)}),
])

export type Drawn = z.infer<typeof DrawnSchema>

const NEVER_READ_WHICH_FACE_DREW =
  'the page reply carried no reading of which face drew here, so whether the face the design states was available to compare against is unknown'

export const readDrawn = (drawn: Drawn | undefined): Drawn => drawn ?? {drew: 'unread', why: NEVER_READ_WHICH_FACE_DREW}

export const StatedTypefaceSchema = z.strictObject({
  family: z.string().min(1),
  style: z.string().min(1).nullable(),
})

export type StatedTypeface = z.infer<typeof StatedTypefaceSchema>

export const RendersSchema = z.discriminatedUnion('renders', [
  z.strictObject({renders: z.literal('family'), family: z.string().min(1)}),
  z.strictObject({renders: z.literal('deferred'), to: z.string().min(1), stack: z.string().min(1)}),
])

export type RenderedFamily = z.infer<typeof RendersSchema>

const spelled = (name: string): string => name.replaceAll(QUOTES, '').replaceAll(SPACES, ' ').trim()

export const readStatedTypeface = (
  stated: string | null | undefined,
  face: string | null = null,
): StatedTypeface | null => {
  if (stated === null || stated === undefined) return null
  const written = spelled(stated)
  const at = written.indexOf(STYLE_SUFFIX)
  const family = spelled(at === -1 ? written : written.slice(0, at))
  const style = at === -1 ? null : spelled(written.slice(at + STYLE_SUFFIX.length))
  if (family === '') return null
  const named = style === null || style === '' ? spelled(face ?? '') : style
  return {family, style: named === '' ? null : named}
}

export const defersToTheSystem = (name: string): boolean => DEFERS_TO_THE_SYSTEM.includes(name.toLowerCase())

export const stackFamilies = (value: string): readonly string[] =>
  value
    .split(',')
    .map(spelled)
    .filter((name) => name !== '')

export const readRenderedFamily = (value: string | null | undefined): RenderedFamily | null => {
  if (value === null || value === undefined) return null
  const [first] = stackFamilies(value)
  if (first === undefined) return null
  return defersToTheSystem(first)
    ? {renders: 'deferred', to: first, stack: spelled(value)}
    : {renders: 'family', family: first}
}

export const stackNames = (value: string, family: string): boolean =>
  stackFamilies(value)
    .map((name) => name.toLowerCase())
    .includes(spelled(family).toLowerCase())

export const namesTheSameTypeface = (stated: StatedTypeface, rendered: string): boolean =>
  stated.family.toLowerCase() === spelled(rendered).toLowerCase()

export const statedFaceIsAbsent = (input: {readonly stated: StatedTypeface; readonly drawn: Drawn}): boolean =>
  'absent' in input.drawn && input.drawn.absent.some((name) => namesTheSameTypeface(input.stated, name))

const drewInstead = (drawn: Drawn): string => {
  if (drawn.drew === 'family') return drawn.family
  if (drawn.drew === 'deferred') return `whichever face this machine answers ${drawn.to} with`
  if (drawn.drew === 'default') return "this browser's own default face"
  return drawn.why
}

export const sayAbsentFace = (input: {readonly stated: StatedTypeface; readonly drawn: Drawn}): string =>
  `the page asks for ${input.stated.family} and this browser could not supply it, so ${drewInstead(input.drawn)} drew instead: every reading taken from these glyphs is taken against a face the design does not state, so whether the page honours the typeface is not established here`
