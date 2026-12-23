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

export const readStatedTypeface = (stated: string | null | undefined): StatedTypeface | null => {
  if (stated === null || stated === undefined) return null
  const written = spelled(stated)
  const at = written.indexOf(STYLE_SUFFIX)
  const family = spelled(at === -1 ? written : written.slice(0, at))
  const style = at === -1 ? null : spelled(written.slice(at + STYLE_SUFFIX.length))
  if (family === '') return null
  return {family, style: style === '' ? null : style}
}

const defers = (name: string): boolean => DEFERS_TO_THE_SYSTEM.includes(name.toLowerCase())

export const readRenderedFamily = (value: string | null | undefined): RenderedFamily | null => {
  if (value === null || value === undefined) return null
  const [first] = value
    .split(',')
    .map(spelled)
    .filter((name) => name !== '')
  if (first === undefined) return null
  return defers(first) ? {renders: 'deferred', to: first, stack: spelled(value)} : {renders: 'family', family: first}
}

export const stackNames = (value: string, family: string): boolean =>
  value
    .split(',')
    .map((name) => spelled(name).toLowerCase())
    .includes(spelled(family).toLowerCase())

export const namesTheSameTypeface = (stated: StatedTypeface, rendered: string): boolean =>
  stated.family.toLowerCase() === spelled(rendered).toLowerCase()
