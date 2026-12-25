import type {Ancestry, DomNode, FomNode} from './nodes.js'
import type {Words} from './stated.js'
import type {TextCase} from './typography.js'

export const TEXT_PROPERTY = 'content'

const NOTHING = 0

const NO_TEXT = ''

const FIRST_LETTER = 1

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
