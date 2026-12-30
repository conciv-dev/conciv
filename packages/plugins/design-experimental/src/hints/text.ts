import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import type {Words} from '../model/stated.js'

export const TextSchema = z.strictObject({
  kind: z.literal('text'),
  target: RefSchema,
  design: RefSchema,
  says: z.string().trim().min(1),
  renders: z.string().nullable(),
  difference: z.enum(['different-words', 'truncated', 'placeholder', 'unread']),
  otherwise: z.array(z.string().trim().min(1)).readonly(),
})

export type Text = z.infer<typeof TextSchema>

export type Difference = Text['difference']

export const NOTHING_ELSE_STATED: readonly string[] = []

const NOTHING = 0

const NO_TEXT = ''

const PLACEHOLDERS: readonly string[] = ['lorem ipsum', 'todo', 'tbd', 'fixme', 'placeholder']

const ELLIPSES: readonly string[] = ['\u2026', '...']

const cutShort = (input: {readonly design: string; readonly page: string}): boolean => {
  const shortened = ELLIPSES.reduce(
    (held, mark) => (held.endsWith(mark) ? held.slice(NOTHING, held.length - mark.length) : held),
    input.page,
  ).trimEnd()
  return shortened !== NO_TEXT && shortened.length < input.design.length && input.design.startsWith(shortened)
}

const standsIn = (input: {readonly design: string; readonly page: string}): boolean =>
  PLACEHOLDERS.some(
    (marker) => input.page.toLowerCase().includes(marker) && !input.design.toLowerCase().includes(marker),
  )

export const readDifference = (words: Words): Difference | null => {
  const {design, page} = words
  if (page === null) return 'unread'
  if (design === page) return null
  if (page === NO_TEXT || standsIn({design, page})) return 'placeholder'
  return cutShort({design, page}) ? 'truncated' : 'different-words'
}
