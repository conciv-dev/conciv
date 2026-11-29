export * as HintMachine from './hint-machine.js'
import {intersection, maxBy, orderBy, uniq, words} from 'es-toolkit'
import type {Design, DesignNode} from '../model/design.js'
import {SEE_FILE, type Hint, type Ranked} from '../model/catalog.js'
import {walkTree} from '../model/tree-machine.js'
import type {DesignDocument} from '../model/document.js'
import type {LogMachine} from '../store/log-machine.js'
import type {Tolerances} from '../tolerances.js'

const VARIANT = 'VARIANT'
const SHORT_TEXT = 6
const NAME_WEIGHT = 0.3
const VARIANT_WEIGHT = 0.1

type Scored = {readonly component: string; readonly specifier: string; readonly score: number; readonly linked: boolean}

type Span = {readonly name: string; readonly start: number; readonly end: number}

function bigrams(text: string): string[] {
  const chars = [...text]
  return chars.slice(1).map((char, index) => `${chars[index] ?? ''}${char}`)
}

function dice(a: string, b: string): number {
  const left = bigrams(a)
  const right = bigrams(b)
  if (left.length + right.length === 0) return 0
  const shared = right.reduce(
    (state, gram) => {
      const at = state.left.indexOf(gram)
      return at === -1 ? state : {left: state.left.toSpliced(at, 1), count: state.count + 1}
    },
    {left, count: 0},
  ).count
  return (2 * shared) / (left.length + right.length)
}

function levenshtein(a: string, b: string): number {
  const left = [...a]
  const right = [...b]
  const first = Array.from({length: right.length + 1}, (_unused, index) => index)
  const last = left.reduce(
    (row, char, i) =>
      row.reduce<number[]>((next, cost, j) => {
        if (j === 0) return [i + 1]
        const replace = (row[j - 1] ?? 0) + (right[j - 1] === char ? 0 : 1)
        return [...next, Math.min(cost + 1, (next[j - 1] ?? 0) + 1, replace)]
      }, []),
    first,
  )
  return last.at(-1) ?? 0
}

export function textSimilarity(a: string, b: string): number {
  if (a === b) return 1
  if (Math.min(a.length, b.length) < SHORT_TEXT) return 1 - levenshtein(a, b) / Math.max(a.length, b.length, 1)
  return dice(a, b)
}

function folded(text: string): string {
  return [...text.toLowerCase()]
    .filter((char) => char.toLowerCase() !== char.toUpperCase() || (char >= '0' && char <= '9'))
    .join('')
}

function lowerWords(text: string): string[] {
  return words(text).map((word) => word.toLowerCase())
}

function variantValues(node: DesignNode): string[] {
  const properties = node.figma?.fields.componentProperties ?? {}
  return Object.values(properties).flatMap((property) =>
    property.type === VARIANT && typeof property.value === 'string' ? [property.value.toLowerCase()] : [],
  )
}

function spansIn(name: string, said: readonly string[]): Span[] {
  const wantedWords = lowerWords(name)
  if (wantedWords.length === 0) return []
  return said.flatMap((_word, start) =>
    wantedWords.every((word, offset) => said[start + offset] === word)
      ? [{name, start, end: start + wantedWords.length}]
      : [],
  )
}

function namedSpans(said: readonly string[], ranked: readonly Ranked[]): Span[] {
  const found = ranked.flatMap((component) => component.names.flatMap((name) => spansIn(name, said)))
  return found.filter(
    (span) =>
      !found.some(
        (other) =>
          other.end - other.start > span.end - span.start && other.start <= span.start && span.end <= other.end,
      ),
  )
}

function textScore(name: string, said: readonly string[], candidate: string | undefined): number {
  if (candidate === undefined) return 0
  if (intersection([...said], lowerWords(candidate)).length === 0) return 0
  return textSimilarity(name, folded(candidate))
}

function scoreComponent(input: {
  readonly name: string
  readonly main: string
  readonly said: readonly string[]
  readonly variants: readonly string[]
  readonly component: Ranked
  readonly spoken: readonly Span[]
}): Scored {
  const {name, main, said, variants, component, spoken} = input
  const link = main === '' ? undefined : component.names.find((candidate) => folded(candidate) === main)
  const whole = link ?? component.names.find((candidate) => spoken.some((span) => span.name === candidate))
  const best = whole ?? maxBy([...component.names], (candidate) => textSimilarity(name, folded(candidate)))
  const nameScore = whole === undefined ? textScore(name, said, best) : 1
  const values =
    component.props === SEE_FILE
      ? []
      : component.props.flatMap((prop) => prop.values.map((value) => value.toLowerCase()))
  const fit = variants.length === 0 ? null : variants.filter((value) => values.includes(value)).length / variants.length
  const score =
    fit === null ? nameScore : (nameScore * NAME_WEIGHT + fit * VARIANT_WEIGHT) / (NAME_WEIGHT + VARIANT_WEIGHT)
  return {
    component: best ?? component.names[0] ?? '',
    specifier: component.specifier,
    score,
    linked: link !== undefined,
  }
}

function bestFor(node: DesignNode, ranked: readonly Ranked[], rules: Tolerances): Scored | null {
  const raw = node.figma?.name ?? ''
  const name = folded(raw)
  if (name === '') return null
  const main = folded(node.figma?.component ?? '')
  const said = lowerWords(raw)
  const spoken = namedSpans(said, ranked)
  const variants = variantValues(node)
  const scored = ranked.map((component) => scoreComponent({name, main, said, variants, component, spoken}))
  const linked = scored.filter((entry) => entry.linked)
  const [top, runner] = orderBy(linked.length > 0 ? linked : scored, [(entry) => entry.score], ['desc'])
  if (top === undefined) return null
  if (runner !== undefined && top.score - runner.score < rules.pairMargin) return null
  return top.linked ? top : {...top, score: Math.min(top.score, 1 - rules.pairMargin)}
}

export function hintNodes(input: {
  readonly design: Design
  readonly ranked: readonly Ranked[]
  readonly hintConfidence: number
  readonly rules: Tolerances
}): Readonly<Record<string, Hint>> {
  return Object.fromEntries(
    walkTree(input.design.root).flatMap(({node}) => {
      const best = bestFor(node, input.ranked, input.rules)
      if (best === null || best.score < input.hintConfidence) return []
      return [[node.id, {component: best.component, specifier: best.specifier, confidence: best.score}] as const]
    }),
  )
}

export function frameworkHints(input: {
  readonly design: Design
  readonly ranked: readonly Ranked[]
  readonly hintConfidence: number
  readonly rules: Tolerances
}): Readonly<Record<string, Readonly<Record<string, Hint>>>> {
  const frameworks = uniq(input.ranked.map((component) => component.framework ?? ''))
  return Object.fromEntries(
    frameworks.map((framework) => [
      framework,
      hintNodes({...input, ranked: input.ranked.filter((component) => (component.framework ?? '') === framework)}),
    ]),
  )
}

const HINT_RULE =
  'a node with hint is probably that project component: import it rather than drawing it, and ignore the hint when it does not fit'

export function hintedDocument(input: {
  readonly document: DesignDocument
  readonly hints: Readonly<Record<string, Hint>>
  readonly section: string | null
}): DesignDocument {
  const {document, hints, section} = input
  const listed = section === null ? document : {...document, components: section}
  if (Object.keys(hints).length === 0) return listed
  return {
    ...listed,
    rules: [...listed.rules, HINT_RULE],
    nodes: listed.nodes.map((node) => {
      const hint = hints[node.id]
      return hint === undefined ? node : {...node, hint}
    }),
  }
}

export function hintRecords(hints: Readonly<Record<string, Hint>>, frame: string): LogMachine.LogRecord[] {
  return Object.entries(hints).map(([node, hint]) => ({
    source: 'hints',
    round: 0,
    fields: {frame, node, hint: hint.component, specifier: hint.specifier, confidence: hint.confidence},
  }))
}
