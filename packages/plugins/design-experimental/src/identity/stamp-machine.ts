import {createHash} from 'node:crypto'
import {Visitor} from 'oxc-parser'
import type {JSXAttribute, JSXElementName, JSXOpeningElement, Program} from 'oxc-parser'
import type {PropShape, Props} from '../model/nodes.js'
import type {Opening} from '../model/opening.js'
import {KEY_ATTRIBUTE, LIST_ATTRIBUTE, SITE_ATTRIBUTE} from '../page/stamps.js'

export const JSX_EXTENSIONS: readonly string[] = ['.jsx', '.tsx']

const DIGEST_BYTES = 4

const FIRST_LINE = 1

const FIRST_COLUMN = 1

const NO_ARGUMENTS = 0

const LIST_PROP = 'key'

const FRAGMENT = 'Fragment'

const BREAKS_LINE = /[\r\n]/u

export const digest = (parts: readonly string[]): string =>
  createHash('shake256', {outputLength: DIGEST_BYTES}).update(JSON.stringify(parts)).digest('base64url')

export const moduleFile = (id: string): string | null => {
  const file = id.split('?')[0] ?? id
  return JSX_EXTENSIONS.some((extension) => file.endsWith(extension)) ? file : null
}

export const parseOpenings = (program: Program): readonly JSXOpeningElement[] => {
  const found: JSXOpeningElement[] = []
  new Visitor({JSXOpeningElement: (node) => void found.push(node)}).visit(program)
  return found
}

const attributeName = (attribute: JSXAttribute): string =>
  attribute.name.type === 'JSXIdentifier'
    ? attribute.name.name
    : `${attribute.name.namespace.name}:${attribute.name.name.name}`

const namedAttribute = (node: JSXOpeningElement, name: string): JSXAttribute | undefined =>
  node.attributes.find(
    (candidate): candidate is JSXAttribute => candidate.type === 'JSXAttribute' && attributeName(candidate) === name,
  )

export const declaredKey = (node: JSXOpeningElement): string | null => {
  const value = namedAttribute(node, KEY_ATTRIBUTE)?.value ?? null
  return value !== null && value.type === 'Literal' && value.value !== '' ? value.value : null
}

export const declaredList = (node: JSXOpeningElement, code: string): string | null => {
  const value = namedAttribute(node, LIST_PROP)?.value ?? null
  if (value === null) return null
  const written = code.slice(value.start, value.end)
  return BREAKS_LINE.test(written) ? null : written
}

export const declaresSite = (node: JSXOpeningElement): boolean => namedAttribute(node, SITE_ATTRIBUTE) !== undefined

const fragmentName = (name: JSXElementName): boolean =>
  name.type === 'JSXIdentifier'
    ? name.name === FRAGMENT
    : name.type === 'JSXMemberExpression' && name.property.name === FRAGMENT

export const stampable = (node: JSXOpeningElement): boolean => !fragmentName(node.name) && !declaresSite(node)

const propKind = (attribute: JSXAttribute): PropShape['kind'] => {
  const {value} = attribute
  if (value === null) return 'boolean'
  if (value.type === 'Literal') return 'text'
  if (value.type === 'JSXElement' || value.type === 'JSXFragment') return 'node'
  const held = value.expression
  if (held.type === 'JSXElement' || held.type === 'JSXFragment') return 'node'
  if (held.type === 'Literal') return typeof held.value === 'boolean' ? 'boolean' : 'text'
  return 'text'
}

export const readProps = (node: JSXOpeningElement): Props =>
  node.attributes.flatMap((attribute): readonly PropShape[] =>
    attribute.type === 'JSXAttribute' ? [{name: attributeName(attribute), kind: propKind(attribute), values: []}] : [],
  )

export const lineStarts = (code: string): readonly number[] => [
  0,
  ...[...code.matchAll(/\n/gu)].map((match) => match.index + 1),
]

export const placeAt = (
  starts: readonly number[],
  offset: number,
): {readonly line: number; readonly column: number} => {
  const index = starts.findLastIndex((start) => start <= offset)
  return {line: index + FIRST_LINE, column: offset - (starts[index] ?? 0) + FIRST_COLUMN}
}

export const readOpenings = (code: string, nodes: readonly JSXOpeningElement[]): readonly Opening[] => {
  const starts = lineStarts(code)
  return nodes.map((node): Opening => {
    const {line, column} = placeAt(starts, node.start)
    return {
      tag: code.slice(node.name.start, node.name.end),
      text: code.slice(node.start, node.end),
      line,
      column,
      declared: declaredKey(node),
      props: readProps(node),
    }
  })
}

export const insertAt = (node: JSXOpeningElement): number =>
  Math.max(node.name.end, node.typeArguments?.end ?? NO_ARGUMENTS, ...node.attributes.map((each) => each.end))

export type Stamp = {
  readonly at: number
  readonly key: string | null
  readonly site: string
  readonly list: string | null
}

const writeAttributes = (stamp: Stamp): string => {
  const key = stamp.key === null ? '' : ` ${KEY_ATTRIBUTE}=${JSON.stringify(stamp.key)}`
  const site = ` ${SITE_ATTRIBUTE}=${JSON.stringify(stamp.site)}`
  const list = stamp.list === null ? '' : ` ${LIST_ATTRIBUTE}=${stamp.list}`
  return `${key}${site}${list}`
}

export const stampedCode = (code: string, stamps: readonly Stamp[]): string => {
  const ordered = [...stamps].toSorted((one, other) => one.at - other.at)
  const parts = ordered.map(
    (stamp, index) => `${code.slice(ordered[index - 1]?.at ?? 0, stamp.at)}${writeAttributes(stamp)}`,
  )
  return `${parts.join('')}${code.slice(ordered.at(-1)?.at ?? 0)}`
}

const LINE_MAPPING = 'AACA'

const FIRST_MAPPING = 'AAAA'

export const lineMappings = (code: string): string =>
  [
    FIRST_MAPPING,
    ...lineStarts(code)
      .slice(1)
      .map(() => LINE_MAPPING),
  ].join(';')
