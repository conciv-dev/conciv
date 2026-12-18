import {
  isGeneralEnclosed,
  isMediaAnd,
  isMediaCondition,
  isMediaConditionList,
  isMediaFeature,
  isMediaInParens,
  isMediaNot,
  isMediaOr,
  isMediaQueryInvalid,
  isMediaQueryWithoutType,
  parse,
  type MediaInParens,
} from '@csstools/media-query-list-parser'
import valueParser, {type Node as ValueNode} from 'postcss-value-parser'

const SIZE_FEATURE = /\b(?:width|height|aspect-ratio|orientation)\b/

const CONDITION_WORDS: readonly string[] = ['and', 'or', 'not', 'only']

const DEVICE_FEATURES = ['device-width', 'device-height', 'device-aspect-ratio']

const ALWAYS = '(width >= 0px)'

const NEVER = '(width < 0px)'

type Box = {width: number; height: number}

type Visit = (entry: {readonly node: unknown; readonly parent: unknown}) => void

export function sizeish(text: string): boolean {
  return SIZE_FEATURE.test(text)
}

export function asProbeQuery(query: string): string {
  return rewriteList(query, (entry) => askTheNonDeviceTwin(entry.node))
}

export function rewriteQuery(text: string, matches: (leaf: string) => boolean): string {
  return rewriteList(text, (entry) => {
    const leaf = sizeLeaf(entry.node)
    if (leaf === null) return
    const shown = leaf.toString()
    const constant = matches(shown.trim()) ? ALWAYS : NEVER
    replaceLeaf(entry.parent, leaf, parsedLeaf(`${leadingSpace(shown)}${constant}`))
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

function rewriteList(text: string, visit: Visit): string {
  try {
    const list = parse(text, {preserveInvalidMediaQueries: true})
    if (list.some(isMediaQueryInvalid)) return text
    for (const query of list) query.walk((entry) => void visit(entry))
    return list.map((query) => query.toString()).join(',')
  } catch {
    return text
  }
}

function sizeLeaf(node: unknown): MediaInParens | null {
  if (!isMediaInParens(node)) return null
  if (!isMediaFeature(node.media) && !isGeneralEnclosed(node.media)) return null
  return sizeish(node.toString()) ? node : null
}

function replaceLeaf(parent: unknown, leaf: MediaInParens, next: MediaInParens | null): void {
  if (next === null) return
  if (isMediaCondition(parent) || isMediaAnd(parent) || isMediaOr(parent) || isMediaNot(parent)) {
    if (parent.media === leaf) parent.media = next
    return
  }
  if (isMediaConditionList(parent) && parent.leading === leaf) parent.leading = next
}

function askTheNonDeviceTwin(node: unknown): void {
  if (!isMediaInParens(node) || !isMediaFeature(node.media)) return
  const name = node.media.feature.name
  const twin = nonDeviceName(name.getName())
  if (twin === null) return
  const named = parsedLeaf(`(${twin}: 0px)`)
  if (named !== null && isMediaFeature(named.media)) name.name = named.media.feature.name.name
}

function nonDeviceName(name: string): string | null {
  const feature = DEVICE_FEATURES.find((candidate) => name.endsWith(candidate))
  if (feature === undefined) return null
  return `${name.slice(0, -feature.length)}${feature.slice('device-'.length)}`
}

function parsedLeaf(query: string): MediaInParens | null {
  const [parsed] = parse(query)
  if (parsed === undefined || !isMediaQueryWithoutType(parsed)) return null
  const leaf = parsed.media.media
  return isMediaInParens(leaf) ? leaf : null
}

function leadingSpace(text: string): string {
  return text.slice(0, text.length - text.trimStart().length)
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
