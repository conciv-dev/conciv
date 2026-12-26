import type {SizeAxis} from '../hints/reach.js'
import type {Box, InsetSide} from '../model/geometry.js'
import type {DomNode, FomNode} from '../model/nodes.js'
import {hasArea} from '../pairing/placement.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'

const {lengthPx} = MEASURED_TOLERANCES

const NOTHING = 0

const ONE = 1

const ALONG: Readonly<Record<SizeAxis, {readonly at: 'x' | 'y'; readonly dim: 'w' | 'h'}>> = {
  width: {at: 'x', dim: 'w'},
  height: {at: 'y', dim: 'h'},
}

const INSETS_OF: Readonly<Record<SizeAxis, {readonly lead: InsetSide; readonly trail: InsetSide}>> = {
  width: {lead: 'left', trail: 'right'},
  height: {lead: 'top', trail: 'bottom'},
}

export type TermRead = 'agrees' | 'shorter' | 'longer' | 'unread'

export type Term =
  | {readonly term: 'inset'; readonly side: InsetSide; readonly reads: TermRead}
  | {readonly term: 'gaps'; readonly reads: TermRead}
  | {readonly term: 'child'; readonly at: number; readonly of: number; readonly name: string; readonly reads: TermRead}

export type Closure =
  | {readonly closes: 'closes'}
  | {readonly closes: 'open'; readonly on: readonly ('design' | 'page')[]}
  | {readonly closes: 'unread'; readonly why: string}

export type Attribution = 'its-own' | 'a-child' | 'unnamed'

export type WidthTerms = {
  readonly axis: SizeAxis
  readonly terms: readonly Term[]
  readonly closure: Closure
  readonly answers: Attribution
}

type Span = {readonly start: number; readonly size: number}

type Laid = {readonly span: Span; readonly lead: number; readonly trail: number; readonly content: number}

const readSpan = (box: Box, axis: SizeAxis): Span => ({start: box[ALONG[axis].at], size: box[ALONG[axis].dim]})

const lowestFirst = (one: Span, other: Span): number => one.start - other.start

const laidOut = (input: {
  readonly box: Box
  readonly children: readonly Span[]
  readonly axis: SizeAxis
}): Laid | null => {
  const span = readSpan(input.box, input.axis)
  if (input.children.length === NOTHING) return null
  const starts = input.children.map((child) => child.start)
  const ends = input.children.map((child) => child.start + child.size)
  const first = Math.min(...starts)
  const last = Math.max(...ends)
  return {span, lead: first - span.start, trail: span.start + span.size - last, content: last - first}
}

const gapsBetween = (children: readonly Span[]): number =>
  [...children]
    .toSorted(lowestFirst)
    .reduce(
      (held, child, index, sorted) =>
        index === NOTHING
          ? held
          : held + (child.start - ((sorted[index - ONE]?.start ?? NOTHING) + (sorted[index - ONE]?.size ?? NOTHING))),
      NOTHING,
    )

const sumsTo = (children: readonly Span[], content: number): boolean =>
  Math.abs(children.reduce((held, child) => held + child.size, NOTHING) + gapsBetween(children) - content) <= lengthPx

const reads = (design: number, page: number): TermRead => {
  if (Math.abs(design - page) <= lengthPx) return 'agrees'
  return page < design ? 'shorter' : 'longer'
}

const DIFFERS: readonly TermRead[] = ['shorter', 'longer']

const differs = (term: Term): boolean => DIFFERS.includes(term.reads)

const ITS_OWN: readonly Term['term'][] = ['inset', 'gaps']

const attributed = (terms: readonly Term[]): Attribution => {
  if (terms.some((term) => ITS_OWN.includes(term.term) && differs(term))) return 'its-own'
  return terms.some((term) => term.term === 'child' && differs(term)) ? 'a-child' : 'unnamed'
}

const HOLDS_NOTHING =
  'the page lays this node out at a length the design does not state, and one of the two sides holds nothing with an area along that axis, so its length is no sum of terms this reader can take apart and the difference is placed in none of them: the cause is not in anything this reading can name, and no length is handed over for it'

const readClosure = (input: {
  readonly design: {readonly laid: Laid; readonly children: readonly Span[]}
  readonly page: {readonly laid: Laid; readonly children: readonly Span[]}
}): Closure => {
  const on = [
    ...(sumsTo(input.design.children, input.design.laid.content) ? [] : (['design'] as const)),
    ...(sumsTo(input.page.children, input.page.laid.content) ? [] : (['page'] as const)),
  ]
  return on.length === NOTHING ? {closes: 'closes'} : {closes: 'open', on}
}

type Paired = {readonly design: FomNode; readonly page: DomNode | null}

const pairedChildren = (input: {
  readonly node: FomNode
  readonly dom: DomNode
  readonly paired: ReadonlyMap<string, string>
}): readonly Paired[] => {
  const byKey = new Map(input.dom.children.map((child) => [child.key, child] as const))
  return input.node.children
    .filter(hasArea)
    .map((design) => ({design, page: byKey.get(input.paired.get(design.key) ?? '') ?? null}))
}

export const readWidthTerms = (input: {
  readonly node: FomNode
  readonly dom: DomNode
  readonly axis: SizeAxis
  readonly paired: ReadonlyMap<string, string>
}): WidthTerms => {
  const {axis} = input
  const children = pairedChildren(input)
  const designSpans = children.map((child) => readSpan(child.design.box, axis))
  const pageSpans = input.dom.children.filter(hasArea).map((child) => readSpan(child.box, axis))
  const design = laidOut({box: input.node.box, children: designSpans, axis})
  const page = laidOut({box: input.dom.box, children: pageSpans, axis})
  if (design === null || page === null)
    return {axis, terms: [], closure: {closes: 'unread', why: HOLDS_NOTHING}, answers: 'unnamed'}
  const {lead, trail} = INSETS_OF[axis]
  const terms: readonly Term[] = [
    {term: 'inset', side: lead, reads: reads(design.lead, page.lead)},
    ...children.map((child, at): Term => ({
      term: 'child',
      at: at + ONE,
      of: children.length,
      name: child.design.name,
      reads: child.page === null ? 'unread' : reads(child.design.box[ALONG[axis].dim], child.page.box[ALONG[axis].dim]),
    })),
    {term: 'gaps', reads: reads(gapsBetween(designSpans), gapsBetween(pageSpans))},
    {term: 'inset', side: trail, reads: reads(design.trail, page.trail)},
  ]
  return {
    axis,
    terms,
    closure: readClosure({
      design: {laid: design, children: designSpans},
      page: {laid: page, children: pageSpans},
    }),
    answers: attributed(terms),
  }
}

const sayRead: Readonly<Record<TermRead, string>> = {
  agrees: 'agrees with the design',
  shorter: 'is shorter than the design states',
  longer: 'is longer than the design states',
  unread: 'is paired to nothing on the page, so it is unread here',
}

const sayTerm = (term: Term): string => {
  if (term.term === 'inset') return `the padding at its ${term.side}`
  if (term.term === 'gaps') return 'the gaps between its children'
  return `child ${String(term.at)} of ${String(term.of)}, ${term.name},`
}

const sayEach = (terms: readonly Term[]): string =>
  terms.map((term) => `${sayTerm(term)} ${sayRead[term.reads]}`).join('; ')

const sayComesFrom = (terms: readonly Term[]): string => {
  const kids = terms.filter((term) => term.term === 'child').length
  return `this ${String(kids)}-child node takes its length from the padding at each end, those children and the gaps between them`
}

const sayClosure = (closure: Closure): string => {
  if (closure.closes === 'unread') return closure.why
  if (closure.closes === 'closes') return ''
  return `, and on the ${closure.on.join(' and ')} side those terms do not sum to the length that side lays out, so something contributes there that this reader does not read and the attribution below is partial`
}

const sayAnswer: Readonly<Record<Attribution, string>> = {
  'its-own':
    'so the length to change is this node\u2019s own padding or gaps, which the project names, and never a length written at the node',
  'a-child':
    'so the departure belongs at that child and not here: every term this node owns agrees with the design, and the same decomposition applies again at the child',
  unnamed:
    'so the page lays this node out at a length the design does not state and no term this reader takes it apart into accounts for it: the cause is not in anything this hint can name, and no length is handed over for it',
}

export const sayWidthTerms = (terms: WidthTerms): string => {
  if (terms.closure.closes === 'unread') return terms.closure.why
  return `${sayComesFrom(terms.terms)}${sayClosure(terms.closure)}: ${sayEach(terms.terms)}, ${sayAnswer[terms.answers]}`
}
