import type {Difference} from '../hints/text.js'
import type {DomNode, FomNode} from '../model/nodes.js'
import type {Agreement, Words} from '../model/stated.js'
import type {TextCase} from '../model/typography.js'

export const TEXT_PROPERTY = 'content'

const NOTHING = 0

const NO_TEXT = ''

const FOLDED_CASES: readonly TextCase[] = ['upper', 'lower', 'title', 'small-caps']

const PLACEHOLDERS: readonly string[] = ['lorem ipsum', 'todo', 'tbd', 'fixme', 'placeholder']

const ELLIPSES: readonly string[] = ['\u2026', '...']

const collapse = (text: string): string => text.normalize('NFC').replaceAll(/\s+/gu, ' ').trim()

const fold = (text: string, folded: boolean): string => (folded ? text.toLowerCase() : text)

const readPageText = (dom: DomNode): string | null =>
  dom.children.length === NOTHING ? collapse(dom.text ?? NO_TEXT) : null

export const readWords = (input: {readonly node: FomNode; readonly dom: DomNode}): Words | null => {
  const run = input.node.text
  if (run === null) return null
  const design = collapse(run.content)
  if (design === NO_TEXT) return null
  return {design, page: readPageText(input.dom), folded: FOLDED_CASES.includes(run.case)}
}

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
  if (words.page === null) return 'unread'
  const design = fold(words.design, words.folded)
  const page = fold(words.page, words.folded)
  if (design === page) return null
  if (page === NO_TEXT || standsIn({design, page})) return 'placeholder'
  return cutShort({design, page}) ? 'truncated' : 'different-words'
}

export const scoreWords = (words: Words): Agreement => {
  const difference = readDifference(words)
  if (difference === null) return 'agrees'
  return difference === 'unread' ? 'unstated' : 'differs'
}
