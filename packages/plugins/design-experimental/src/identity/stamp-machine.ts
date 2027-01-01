import {Visitor} from 'oxc-parser'
import {createHash} from 'node:crypto'
import type {Opening} from '../model/opening.js'
import type {PlannedOpening} from './fom-sites.js'
import type {Props, PropShape, Source} from '../model/nodes.js'
import {FOM_ATTRIBUTE, KEY_ATTRIBUTE, LIST_ATTRIBUTE, SITE_ATTRIBUTE} from '../page/stamps.js'
import type {Expression, JSXAttribute, JSXElementName, JSXOpeningElement, JSXSpreadAttribute, Program} from 'oxc-parser'

const JSX_EXTENSIONS: readonly string[] = ['.jsx', '.tsx']

const DIGEST_BYTES = 4

const FIRST_LINE = 1

const FIRST_COLUMN = 1

const NO_ARGUMENTS = 0

const LIST_PROP = 'key'

const FRAGMENT = 'Fragment'

const BREAKS_LINE = /[\r\n]/u

const PATH_SPECIFIER = /^[./]/u

const ALIAS_SPECIFIER = /^[~#]/u

const SCOPE_MARK = '@'

const SCOPE_MARK_ALONE = 1

const COALESCE = ' ?? '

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

const hostElement = (name: JSXElementName): boolean => {
  if (name.type !== 'JSXIdentifier') return false
  const first = name.name.charAt(0)
  return first !== first.toUpperCase()
}

export type Imports = Readonly<Record<string, string>>

export const readImports = (program: Program): Imports =>
  Object.fromEntries(
    program.body.flatMap((statement): readonly (readonly [string, string])[] =>
      statement.type === 'ImportDeclaration' && statement.importKind !== 'type' && statement.source.value !== ''
        ? statement.specifiers.flatMap((specifier) =>
            specifier.type === 'ImportSpecifier' && specifier.importKind === 'type'
              ? []
              : [[specifier.local.name, statement.source.value] as const],
          )
        : [],
    ),
  )

export const pathSpecifier = (specifier: string): boolean => PATH_SPECIFIER.test(specifier)

export const packageName = (specifier: string): string | null => {
  if (PATH_SPECIFIER.test(specifier) || ALIAS_SPECIFIER.test(specifier)) return null
  const [first, second] = specifier.split('/')
  if (first === undefined || first === '') return null
  if (!first.startsWith(SCOPE_MARK)) return first
  return first.length > SCOPE_MARK_ALONE && second !== undefined && second !== '' ? `${first}/${second}` : null
}

export const elementName = (name: JSXElementName): string | null => {
  if (name.type === 'JSXIdentifier') return name.name
  return name.type === 'JSXMemberExpression' ? elementName(name.object) : null
}

const readSource = (input: {
  readonly name: JSXElementName
  readonly imports: Imports
  readonly version: (pkg: string) => string | null
}): Source | null => {
  if (hostElement(input.name)) return null
  const local = elementName(input.name)
  const specifier = local === null ? undefined : input.imports[local]
  if (specifier === undefined) return null
  const pkg = packageName(specifier)
  return {specifier, pkg, version: pkg === null ? null : input.version(pkg)}
}

const attributeName = (attribute: JSXAttribute): string =>
  attribute.name.type === 'JSXIdentifier'
    ? attribute.name.name
    : `${attribute.name.namespace.name}:${attribute.name.name.name}`

const namedAttribute = (node: JSXOpeningElement, name: string): JSXAttribute | undefined =>
  node.attributes.find(
    (candidate): candidate is JSXAttribute => candidate.type === 'JSXAttribute' && attributeName(candidate) === name,
  )

const declaredKey = (node: JSXOpeningElement): string | null => {
  const value = namedAttribute(node, KEY_ATTRIBUTE)?.value ?? null
  return value !== null && value.type === 'Literal' && value.value !== '' ? value.value : null
}

export type ListDecline = 'spans-lines' | 'no-value' | 'repeats-work'

export type ListReading =
  | {readonly kind: 'none'}
  | {readonly kind: 'repeatable'; readonly written: string; readonly read: string}
  | {readonly kind: 'declined'; readonly why: ListDecline}

const READ_WHOLE: readonly Expression['type'][] = ['Literal', 'Identifier', 'ThisExpression']

const NO_COERCION: readonly string[] = ['!', 'typeof', 'void']

const readParts = (node: Expression): readonly Expression[] | null => {
  if (READ_WHOLE.includes(node.type)) return []
  if (node.type === 'TemplateLiteral') return node.expressions
  if (node.type === 'LogicalExpression') return [node.left, node.right]
  if (node.type === 'ConditionalExpression') return [node.test, node.consequent, node.alternate]
  if (node.type === 'UnaryExpression') return NO_COERCION.includes(node.operator) ? [node.argument] : null
  if (node.type === 'MemberExpression') return node.computed ? [node.object, node.property] : [node.object]
  return readThrough(node)
}

const readThrough = (node: Expression): readonly Expression[] | null => {
  if (node.type === 'ParenthesizedExpression' || node.type === 'TSNonNullExpression') return [node.expression]
  if (node.type === 'TSAsExpression' || node.type === 'ChainExpression') return [node.expression]
  return null
}

const plainRead = (node: Expression): boolean => {
  const parts = readParts(node)
  return parts !== null && parts.every((each) => plainRead(each))
}

export const listReading = (node: JSXOpeningElement, code: string): ListReading => {
  const value = namedAttribute(node, LIST_PROP)?.value ?? null
  if (value === null) return {kind: 'none'}
  const written = code.slice(value.start, value.end)
  if (BREAKS_LINE.test(written)) return {kind: 'declined', why: 'spans-lines'}
  if (value.type === 'Literal') return {kind: 'repeatable', written, read: written}
  if (value.type !== 'JSXExpressionContainer') return {kind: 'declined', why: 'repeats-work'}
  if (value.expression.type === 'JSXEmptyExpression') return {kind: 'declined', why: 'no-value'}
  const read = code.slice(value.expression.start, value.expression.end)
  return plainRead(value.expression) ? {kind: 'repeatable', written, read} : {kind: 'declined', why: 'repeats-work'}
}

type Nesting = {readonly opening: number; readonly start: number; readonly end: number}

const parseNestings = (program: Program): readonly Nesting[] => {
  const found: Nesting[] = []
  new Visitor({
    JSXElement: (node) => void found.push({opening: node.openingElement.start, start: node.start, end: node.end}),
  }).visit(program)
  return found
}

const holds = (nesting: Nesting, node: JSXOpeningElement): boolean =>
  nesting.start < node.start && node.start < nesting.end

const forwardedRow = (node: JSXOpeningElement, code: string): string | null => {
  const spread = node.attributes.findLast(
    (candidate): candidate is JSXSpreadAttribute => candidate.type === 'JSXSpreadAttribute',
  )
  if (spread === undefined) return null
  const written = code.slice(spread.argument.start, spread.argument.end)
  if (BREAKS_LINE.test(written) || !plainRead(spread.argument)) return null
  return `(${written})[${JSON.stringify(LIST_ATTRIBUTE)}]`
}

export const rowReads = (input: {
  readonly program: Program
  readonly nodes: readonly JSXOpeningElement[]
  readonly code: string
}): readonly (string | null)[] => {
  const read = new Map<number, string>()
  for (const node of input.nodes) {
    const list = listReading(node, input.code)
    if (list.kind === 'repeatable') read.set(node.start, list.read)
  }
  const nestings = parseNestings(input.program).toSorted((one, other) => other.start - one.start)
  const enclosing = (node: JSXOpeningElement): string | null => {
    const above = nestings.find((nesting) => holds(nesting, node) && read.has(nesting.opening))
    return above === undefined ? null : (read.get(above.opening) ?? null)
  }
  for (const node of input.nodes) {
    const given = read.has(node.start) ? null : forwardedRow(node, input.code)
    if (given === null) continue
    const above = enclosing(node)
    read.set(node.start, above === null ? given : `${given}${COALESCE}${above}`)
  }
  return input.nodes.map((node): string | null => read.get(node.start) ?? enclosing(node))
}

const declaresSite = (node: JSXOpeningElement): boolean => namedAttribute(node, SITE_ATTRIBUTE) !== undefined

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

const readProps = (node: JSXOpeningElement): Props =>
  node.attributes.flatMap((attribute): readonly PropShape[] =>
    attribute.type === 'JSXAttribute' ? [{name: attributeName(attribute), kind: propKind(attribute), values: []}] : [],
  )

const lineStarts = (code: string): readonly number[] => [
  0,
  ...[...code.matchAll(/\n/gu)].map((match) => match.index + 1),
]

const placeAt = (starts: readonly number[], offset: number): {readonly line: number; readonly column: number} => {
  const index = starts.findLastIndex((start) => start <= offset)
  return {line: index + FIRST_LINE, column: offset - (starts[index] ?? 0) + FIRST_COLUMN}
}

export const readOpenings = (input: {
  readonly code: string
  readonly nodes: readonly JSXOpeningElement[]
  readonly imports: Imports
  readonly version: (pkg: string) => string | null
}): readonly Opening[] => {
  const starts = lineStarts(input.code)
  return input.nodes.map((node): Opening => {
    const {line, column} = placeAt(starts, node.start)
    return {
      tag: input.code.slice(node.name.start, node.name.end),
      text: input.code.slice(node.start, node.end),
      line,
      column,
      declared: declaredKey(node),
      props: readProps(node),
      source: readSource({name: node.name, imports: input.imports, version: input.version}),
    }
  })
}

export const insertAt = (node: JSXOpeningElement): number =>
  Math.max(node.name.end, node.typeArguments?.end ?? NO_ARGUMENTS, ...node.attributes.map((each) => each.end))

export type Replaced = {readonly start: number; readonly end: number}

export type KeyWriting =
  | {readonly kind: 'write'; readonly value: string; readonly over: Replaced | null}
  | {readonly kind: 'kept'}
  | {readonly kind: 'declined'}

const writableValue = (attribute: JSXAttribute): boolean =>
  attribute.value === null || attribute.value.type === 'Literal'

export const stampKey = (node: JSXOpeningElement, key: string): KeyWriting => {
  const attribute = namedAttribute(node, KEY_ATTRIBUTE)
  if (attribute === undefined) return {kind: 'write', value: key, over: null}
  if (!writableValue(attribute)) return {kind: 'declined'}
  if (declaredKey(node) === key) return {kind: 'kept'}
  return {kind: 'write', value: key, over: {start: attribute.start, end: attribute.end}}
}

export type FomWriting =
  | {readonly kind: 'write'; readonly value: string}
  | {readonly kind: 'rows'; readonly written: string; readonly rows: number}
  | {readonly kind: 'unaddressed'; readonly rows: number}
  | {readonly kind: 'kept'}
  | {readonly kind: 'declined'}

const NO_ROWS = 0

const rowsRead = (rows: ReadonlyMap<string, string>, read: string): string =>
  `{(${JSON.stringify(Object.fromEntries(rows))})[\`\${${read}}\`]}`

export const stampFom = (input: {
  readonly node: JSXOpeningElement
  readonly row: string | null
  readonly planned: PlannedOpening | null
}): FomWriting => {
  if (namedAttribute(input.node, FOM_ATTRIBUTE) !== undefined) return {kind: 'kept'}
  const {planned, row} = input
  if (planned === null) return {kind: 'declined'}
  const rows = planned.rows.size
  if (row !== null && rows > NO_ROWS) return {kind: 'rows', written: rowsRead(planned.rows, row), rows}
  if (planned.alone !== null) return {kind: 'write', value: planned.alone}
  return rows > NO_ROWS ? {kind: 'unaddressed', rows} : {kind: 'declined'}
}

export type Stamp = {
  readonly at: number
  readonly key: KeyWriting
  readonly site: string
  readonly list: ListReading
  readonly fom: FomWriting
}

export type DeclinedList = {readonly site: string; readonly why: ListDecline}

export const declinedLists = (stamps: readonly Stamp[]): readonly DeclinedList[] =>
  stamps.flatMap((stamp): readonly DeclinedList[] =>
    stamp.list.kind === 'declined' ? [{site: stamp.site, why: stamp.list.why}] : [],
  )

export const declinedKeys = (stamps: readonly Stamp[]): readonly string[] =>
  stamps.flatMap((stamp): readonly string[] => (stamp.key.kind === 'declined' ? [stamp.site] : []))

export type UnaddressedFom = {readonly site: string; readonly rows: number}

export const unaddressedFoms = (stamps: readonly Stamp[]): readonly UnaddressedFom[] =>
  stamps.flatMap((stamp): readonly UnaddressedFom[] =>
    stamp.fom.kind === 'unaddressed' ? [{site: stamp.site, rows: stamp.fom.rows}] : [],
  )

export type WrittenFom = {readonly site: string; readonly node: string | null; readonly rows: number}

export const writtenFoms = (stamps: readonly Stamp[]): readonly WrittenFom[] =>
  stamps.flatMap((stamp): readonly WrittenFom[] => {
    if (stamp.fom.kind === 'write') return [{site: stamp.site, node: stamp.fom.value, rows: NO_ROWS}]
    return stamp.fom.kind === 'rows' ? [{site: stamp.site, node: null, rows: stamp.fom.rows}] : []
  })

type Edit = {readonly start: number; readonly end: number; readonly text: string}

const writtenKey = (value: string): string => `${KEY_ATTRIBUTE}=${JSON.stringify(value)}`

const writtenFom = (fom: FomWriting): string => {
  if (fom.kind === 'write') return ` ${FOM_ATTRIBUTE}=${JSON.stringify(fom.value)}`
  return fom.kind === 'rows' ? ` ${FOM_ATTRIBUTE}=${fom.written}` : ''
}

const stampEdits = (stamp: Stamp): readonly Edit[] => {
  const {key} = stamp
  const added = key.kind === 'write' && key.over === null ? ` ${writtenKey(key.value)}` : ''
  const site = ` ${SITE_ATTRIBUTE}=${JSON.stringify(stamp.site)}`
  const list = stamp.list.kind === 'repeatable' ? ` ${LIST_ATTRIBUTE}=${stamp.list.written}` : ''
  const fom = writtenFom(stamp.fom)
  const replaced: readonly Edit[] =
    key.kind === 'write' && key.over !== null
      ? [{start: key.over.start, end: key.over.end, text: writtenKey(key.value)}]
      : []
  return [...replaced, {start: stamp.at, end: stamp.at, text: `${added}${site}${list}${fom}`}]
}

export const stampedCode = (code: string, stamps: readonly Stamp[]): string => {
  const ordered = stamps.flatMap((stamp) => stampEdits(stamp)).toSorted((one, other) => one.start - other.start)
  const parts = ordered.map((edit, index) => `${code.slice(ordered[index - 1]?.end ?? 0, edit.start)}${edit.text}`)
  return `${parts.join('')}${code.slice(ordered.at(-1)?.end ?? 0)}`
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
