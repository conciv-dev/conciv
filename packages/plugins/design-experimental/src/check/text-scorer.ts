import type {Difference} from '../hints/text.js'
import type {DomNode, FomNode} from '../model/nodes.js'
import type {Agreement, Words} from '../model/stated.js'
import type {Tree} from '../model/tree.js'
import type {TextCase} from '../model/typography.js'

export const TEXT_PROPERTY = 'content'

const NOTHING = 0

const NO_TEXT = ''

const FIRST_LETTER = 1

const PLACEHOLDERS: readonly string[] = ['lorem ipsum', 'todo', 'tbd', 'fixme', 'placeholder']

const ELLIPSES: readonly string[] = ['\u2026', '...']

const collapse = (text: string): string => text.normalize('NFC').replaceAll(/\s+/gu, ' ').trim()

const capitalised = (text: string): string =>
  text
    .split(' ')
    .map((word) => word.slice(NOTHING, FIRST_LETTER).toUpperCase() + word.slice(FIRST_LETTER))
    .join(' ')

const asStated = (text: string, stated: TextCase): string => {
  if (stated === 'upper') return text.toUpperCase()
  if (stated === 'lower') return text.toLowerCase()
  if (stated === 'title') return capitalised(text)
  return text
}

export type Ancestry = ReadonlyMap<string, DomNode>

export const readDomParents = (tree: Tree<DomNode>): Ancestry => {
  const held = new Map<string, DomNode>()
  for (const node of Object.values(tree.byKey)) for (const child of node.children) held.set(child.key, node)
  return held
}

const sparse = (text: string): string => text.normalize('NFC').replaceAll(/\s+/gu, NO_TEXT)

const subtreeLetters = (dom: DomNode): number =>
  sparse(dom.text ?? NO_TEXT).length + dom.children.reduce((held, child) => held + subtreeLetters(child), NOTHING)

const readPageText = (dom: DomNode): string | null => {
  const whole = collapse(dom.rendered ?? NO_TEXT)
  return sparse(whole).length < subtreeLetters(dom) ? null : whole
}

const readRendered = (input: {
  readonly dom: DomNode
  readonly parents: Ancestry
  readonly design: string
}): string | null => {
  const own = readPageText(input.dom)
  if (own === input.design) return own
  const climb = (node: DomNode): string | null => {
    const above = input.parents.get(node.key)
    if (above === undefined) return null
    const page = readPageText(above)
    if (page === null || page.length > input.design.length) return null
    return page === input.design ? page : climb(above)
  }
  return climb(input.dom) ?? own
}

export const readWords = (input: {
  readonly node: FomNode
  readonly dom: DomNode
  readonly parents: Ancestry
}): Words | null => {
  const run = input.node.text
  if (run === null || run.content === null) return null
  const design = asStated(collapse(run.content), run.case)
  if (design === NO_TEXT) return null
  return {design, page: readRendered({dom: input.dom, parents: input.parents, design})}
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
  const {design, page} = words
  if (page === null) return 'unread'
  if (design === page) return null
  if (page === NO_TEXT || standsIn({design, page})) return 'placeholder'
  return cutShort({design, page}) ? 'truncated' : 'different-words'
}

export const scoreWords = (words: Words): Agreement => {
  const difference = readDifference(words)
  if (difference === null) return 'agrees'
  return difference === 'unread' ? 'unstated' : 'differs'
}
