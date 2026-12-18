import {
  isGeneralEnclosed,
  isMediaFeature,
  isMediaInParens,
  parse,
  type MediaInParensWalkerEntry,
  type MediaQuery,
} from '@csstools/media-query-list-parser'
import valueParser, {type Node as ValueNode} from 'postcss-value-parser'

const SIZE_FEATURE = /\b(?:width|height|aspect-ratio|orientation)\b/

const CONDITION_WORDS: readonly string[] = ['and', 'or', 'not', 'only']

const DEVICE_FEATURES = ['device-width', 'device-height', 'device-aspect-ratio']

const ALWAYS = '(width >= 0px)'

const NEVER = '(width < 0px)'

type Box = {width: number; height: number}

type Span = {readonly start: number; readonly end: number}

type Edit = Span & {readonly text: string}

export function sizeish(text: string): boolean {
  return SIZE_FEATURE.test(text)
}

export function asProbeQuery(query: string): string {
  return rewritten(query, (node) => {
    if (!isMediaInParens(node) || !isMediaFeature(node.media)) return null
    const twin = nonDeviceName(node.media.getName())
    const name = node.media.getNameToken()
    const at = between(name[2], name[3] + 1)
    return twin === null || at === null ? null : {...at, text: twin}
  })
}

export function rewriteQuery(text: string, matches: (leaf: string) => boolean): string {
  return rewritten(text, (node) => {
    const at = leafSpan(node)
    if (at === null) return null
    const leaf = text.slice(at.start, at.end)
    return sizeish(leaf) ? {...at, text: matches(leaf) ? ALWAYS : NEVER} : null
  })
}

export function rewriteUnits(value: string): string {
  return rewriteValue(value, (amount, axis) => `calc(${amount} * var(--conciv-${axis}, 1${axis}))`)
}

export function literalUnits(value: string, size: Box): string {
  return rewriteValue(value, (amount, axis) => `${trim((amount * basis(axis, size)) / 100)}px`)
}

export function rewriteSizes(text: string, matches: (leaf: string) => boolean, size: Box): string {
  return splitEntries(valueParser(text).nodes)
    .map((entry) => rewriteEntry(entry, matches, size))
    .join(', ')
}

function rewritten(text: string, edit: (node: MediaInParensWalkerEntry) => Edit | null): string {
  const edits: Edit[] = []
  for (const query of readableQueries(text))
    query.walk((entry) => {
      const found = edit(entry.node)
      if (found !== null) edits.push(found)
    })
  return edits
    .toSorted((one, other) => other.start - one.start)
    .reduce((out, found) => `${out.slice(0, found.start)}${found.text}${out.slice(found.end)}`, text)
}

function readableQueries(text: string): readonly MediaQuery[] {
  try {
    return parse(text)
  } catch {
    return []
  }
}

function leafSpan(node: MediaInParensWalkerEntry): Span | null {
  if (!isMediaInParens(node)) return null
  if (!isMediaFeature(node.media) && !isGeneralEnclosed(node.media)) return null
  const tokens = node.tokens()
  const open = tokens.find((token) => token[1] === '(')
  const close = tokens.findLast((token) => token[1] === ')')
  return open === undefined || close === undefined ? null : between(open[2], close[3] + 1)
}

function between(start: number, end: number): Span | null {
  return start < 0 || end <= start ? null : {start, end}
}

function nonDeviceName(name: string): string | null {
  const feature = DEVICE_FEATURES.find((candidate) => name.endsWith(candidate))
  if (feature === undefined) return null
  return `${name.slice(0, -feature.length)}${feature.slice('device-'.length)}`
}

function splitEntries(nodes: readonly ValueNode[]): ValueNode[][] {
  const entries: ValueNode[][] = [[]]
  for (const node of nodes) {
    if (node.type === 'div' && node.value === ',') entries.push([])
    else entries[entries.length - 1]?.push(node)
  }
  return entries
}

function rewriteEntry(nodes: ValueNode[], matches: (leaf: string) => boolean, size: Box): string {
  const end = conditionEnd(nodes)
  const length = valueParser.stringify(nodes.slice(end)).trim()
  if (end === 0 || length === '') return literalUnits(valueParser.stringify(nodes).trim(), size)
  const condition = valueParser.stringify(nodes.slice(0, end)).trim()
  return `${rewriteQuery(condition, matches)} ${literalUnits(length, size)}`
}

function conditionEnd(nodes: readonly ValueNode[]): number {
  let end = 0
  for (const [index, node] of nodes.entries()) {
    if (node.type === 'space' || node.type === 'comment') continue
    if (!startsACondition(node)) break
    end = index + 1
  }
  return end
}

function startsACondition(node: ValueNode): boolean {
  if (node.type === 'function') return node.value === ''
  return node.type === 'word' && CONDITION_WORDS.includes(node.value.toLowerCase())
}

function rewriteValue(value: string, to: (amount: number, axis: string) => string): string {
  const parsed = valueParser(value)
  parsed.walk((node) => {
    if (node.type === 'function' && node.value.toLowerCase() === 'url') return false
    if (node.type === 'word') node.value = rewriteWord(node.value, to)
    return undefined
  })
  return parsed.toString()
}

function rewriteWord(word: string, to: (amount: number, axis: string) => string): string {
  return word
    .split(';')
    .map((part) => rewriteAmount(part, to))
    .join(';')
}

function rewriteAmount(part: string, to: (amount: number, axis: string) => string): string {
  const parsed = valueParser.unit(part)
  if (parsed === false) return part
  const axis = readAxis(parsed.unit)
  return axis === null ? part : to(Number(parsed.number), axis)
}

function readAxis(name: string): string | null {
  const unit = name.toLowerCase()
  const base = unit.length > 2 && 'sld'.includes(unit.slice(0, 1)) ? unit.slice(1) : unit
  if (base === 'vw' || base === 'vi') return 'vw'
  if (base === 'vh' || base === 'vb') return 'vh'
  return base === 'vmin' || base === 'vmax' ? base : null
}

function basis(name: string, size: Box) {
  if (name === 'vw') return size.width
  if (name === 'vh') return size.height
  return name === 'vmin' ? Math.min(size.width, size.height) : Math.max(size.width, size.height)
}

function trim(pixels: number) {
  return String(Math.round(pixels * 1000) / 1000)
}
