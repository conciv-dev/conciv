export * as StampMachine from './stamp-machine.js'
import {createHash} from 'node:crypto'
import {isAbsolute, relative, sep} from 'node:path'
import {diffArrays} from 'diff'
import {takeWhile} from 'es-toolkit'
import MagicString from 'magic-string'
import {Visitor} from 'oxc-parser'
import type {
  Expression,
  ImportDeclaration,
  JSXAttribute,
  JSXElementName,
  JSXMemberExpressionObject,
  JSXOpeningElement,
  Program,
} from 'oxc-parser'
import type {Live} from '../model/live.js'

export const KEY_ATTRIBUTE = 'data-conciv-key'
export const SITE_ATTRIBUTE = 'data-conciv-site'
export const STAMP_MODULE = 'virtual:conciv-design/stamp'
export const STAMP_MODULE_ID = '\0conciv-design-stamp'
export const STAMP_FUNCTION = 'concivStamp'

export const STAMP_PROPS_FUNCTION = 'concivStampProps'

const KEY = JSON.stringify(KEY_ATTRIBUTE)
const SITE = JSON.stringify(SITE_ATTRIBUTE)

export const STAMP_MODULE_CODE = [
  'const plain = new Map()',
  'const held = new Map()',
  'function wrap(key, site, userRef, assign) {',
  '  return function (node) {',
  "    if (typeof Element !== 'undefined' && node instanceof Element) {",
  `      if (!node.hasAttribute(${KEY})) node.setAttribute(${KEY}, key)`,
  `      node.setAttribute(${SITE}, site)`,
  '    }',
  "    if (typeof userRef === 'function') return userRef(node)",
  "    if (userRef !== null && typeof userRef === 'object' && Object.hasOwn(userRef, 'current')) userRef.current = node",
  '    else if (assign !== undefined) assign(node)',
  '  }',
  '}',
  `export function ${STAMP_FUNCTION}(key, site, userRef, assign) {`,
  '  if (assign !== undefined) return wrap(key, site, userRef, assign)',
  "  const id = key + '\\u0000' + site",
  '  if (userRef === undefined || userRef === null) {',
  '    const found = plain.get(id)',
  '    if (found !== undefined) return found',
  '    const made = wrap(key, site, userRef, undefined)',
  '    plain.set(id, made)',
  '    return made',
  '  }',
  "  if (typeof userRef !== 'function' && typeof userRef !== 'object') return wrap(key, site, userRef, undefined)",
  '  const refs = held.get(id) ?? new WeakMap()',
  '  held.set(id, refs)',
  '  const found = refs.get(userRef)',
  '  if (found !== undefined) return found',
  '  const made = wrap(key, site, userRef, undefined)',
  '  refs.set(userRef, made)',
  '  return made',
  '}',
  'function plainFunction(type) {',
  "  return typeof type === 'function' && !(type.prototype && type.prototype.isReactComponent)",
  '}',
  `export function ${STAMP_PROPS_FUNCTION}(type, key, site) {`,
  "  const memo = type !== null && typeof type === 'object' && type.$$typeof === Symbol.for('react.memo')",
  `  return plainFunction(memo ? type.type : type) ? {} : {ref: ${STAMP_FUNCTION}(key, site, undefined, undefined)}`,
  '}',
  '',
].join('\n')

const JSX_EXTENSIONS = ['.jsx', '.tsx']
const FRAMEWORK_PACKAGES = ['solid-js', 'react', 'react-dom']
const REF = 'ref'

export type Opening = {readonly text: string; readonly tag: string}

export type Place = {readonly line: number; readonly column: number}

export type KeyedFile = {
  readonly relative: string
  readonly openings: readonly Opening[]
  readonly keys: readonly (string | null)[]
  readonly places: readonly Place[]
}

export type KeyFiles = Readonly<Record<string, KeyedFile>>

export type Parsed = {
  readonly openings: readonly JSXOpeningElement[]
  readonly imported: readonly string[]
  readonly assignable: readonly string[]
  readonly importAt: number
}

export type Disk = {readonly text: string; readonly openings: readonly JSXOpeningElement[]}

export type Stamped = {
  readonly output: {readonly code: string; readonly map: ReturnType<MagicString['generateMap']>} | null
  readonly keyed: KeyedFile | null
}

type Pair = readonly [number, number]

type Gap = {readonly from: number; readonly fromEnd: number; readonly to: number; readonly toEnd: number}

type Walk = {
  readonly from: number
  readonly to: number
  readonly gapFrom: number
  readonly gapTo: number
  readonly pairs: readonly Pair[]
  readonly gaps: readonly Gap[]
}

export type Stamp = {
  readonly index: number
  readonly node: JSXOpeningElement
  readonly key: string | null
  readonly site: boolean
}

export type Keys = {
  readonly relativePath: string
  readonly stamps: readonly Stamp[]
  readonly keyed: KeyedFile | null
}

export function moduleFile(id: string): string | null {
  const file = id.split('?')[0] ?? id
  return JSX_EXTENSIONS.some((extension) => file.endsWith(extension)) ? file : null
}

export function readParsed(program: Program): Parsed {
  const openings: JSXOpeningElement[] = []
  const assignable: string[] = []
  new Visitor({
    JSXOpeningElement: (node) => void openings.push(node),
    VariableDeclaration: (node) => {
      if (node.kind === 'const') return
      node.declarations.forEach((declarator) => {
        if (declarator.id.type === 'Identifier') assignable.push(declarator.id.name)
      })
    },
  }).visit(program)
  const directives = takeWhile(
    program.body,
    (statement) =>
      statement.type === 'ExpressionStatement' &&
      statement.expression.type === 'Literal' &&
      typeof statement.expression.value === 'string',
  )
  return {
    openings,
    imported: program.body
      .filter((statement): statement is ImportDeclaration => statement.type === 'ImportDeclaration')
      .filter((statement) => !frameworkPackage(statement.source.value))
      .flatMap((statement) => statement.specifiers)
      .map((specifier) => specifier.local.name),
    assignable,
    importAt: directives.at(-1)?.end ?? 0,
  }
}

function frameworkPackage(specifier: string): boolean {
  return FRAMEWORK_PACKAGES.some((name) => specifier === name || specifier.startsWith(`${name}/`))
}

export function hostElement(name: JSXElementName): boolean {
  const first = name.type === 'JSXIdentifier' ? name.name.charAt(0) : ''
  return first !== first.toUpperCase()
}

function tagRoot(name: JSXElementName | JSXMemberExpressionObject): string {
  if (name.type === 'JSXIdentifier') return name.name
  if (name.type === 'JSXMemberExpression') return tagRoot(name.object)
  return ''
}

export function calledComponent(node: JSXOpeningElement, imported: readonly string[]): boolean {
  if (hostElement(node.name) || readAttribute(node, SITE_ATTRIBUTE) !== undefined) return false
  return imported.includes(tagRoot(node.name))
}

export function readAttribute(node: JSXOpeningElement, name: string): JSXAttribute | undefined {
  return node.attributes.find(
    (candidate): candidate is JSXAttribute =>
      candidate.type === 'JSXAttribute' && candidate.name.type === 'JSXIdentifier' && candidate.name.name === name,
  )
}

export function literalKey(node: JSXOpeningElement | undefined): string | null {
  if (node === undefined) return null
  const value = readAttribute(node, KEY_ATTRIBUTE)?.value ?? null
  return value?.type === 'Literal' && value.value !== '' ? value.value : null
}

export function insertAt(node: JSXOpeningElement): number {
  return Math.max(node.name.end, node.typeArguments?.end ?? 0, ...node.attributes.map((each) => each.end))
}

function nameEnd(node: JSXOpeningElement): number {
  return Math.max(node.name.end, node.typeArguments?.end ?? 0)
}

export function lineStarts(code: string): readonly number[] {
  return [0, ...[...code.matchAll(/\n/g)].map((match) => match.index + 1)]
}

export function placeAt(starts: readonly number[], offset: number): Place {
  const index = starts.findLastIndex((start) => start <= offset)
  return {line: index + 1, column: offset - (starts[index] ?? 0) + 1}
}

export function readOpenings(text: string, openings: readonly JSXOpeningElement[]): Opening[] {
  return openings.map((node) => ({
    text: text.slice(node.start, node.end),
    tag: text.slice(node.name.start, node.name.end),
  }))
}

export function mintKey(input: {readonly relativePath: string; readonly index: number; readonly text: string}): string {
  return createHash('shake256', {outputLength: 4})
    .update(JSON.stringify([input.relativePath, input.index, input.text]))
    .digest('base64url')
}

export function carriedKeys(
  before: KeyedFile | undefined,
  after: readonly Opening[],
): Readonly<Record<number, string>> {
  if (before === undefined) return {}
  const exact = align(before.openings, after, (left, right) => left.text === right.text)
  const retagged = exact.gaps.flatMap((gap) =>
    align(before.openings.slice(gap.from, gap.fromEnd), after.slice(gap.to, gap.toEnd), (left, right) => {
      return left.tag === right.tag
    }).pairs.map(([from, to]): Pair => [from + gap.from, to + gap.to]),
  )
  return Object.fromEntries(
    [...exact.pairs, ...retagged].flatMap(([from, to]) => {
      const key = before.keys[from]
      return key === null || key === undefined ? [] : [[to, key] as const]
    }),
  )
}

function align(
  before: readonly Opening[],
  after: readonly Opening[],
  same: (left: Opening, right: Opening) => boolean,
): {readonly pairs: readonly Pair[]; readonly gaps: readonly Gap[]} {
  const start: Walk = {from: 0, to: 0, gapFrom: 0, gapTo: 0, pairs: [], gaps: []}
  const walked = diffArrays([...before], [...after], {comparator: same}).reduce((walk, change): Walk => {
    if (change.added) return {...walk, to: walk.to + change.count}
    if (change.removed) return {...walk, from: walk.from + change.count}
    const kept = Array.from({length: change.count}, (_unused, offset): Pair => [walk.from + offset, walk.to + offset])
    const from = walk.from + change.count
    const to = walk.to + change.count
    return {from, to, gapFrom: from, gapTo: to, pairs: [...walk.pairs, ...kept], gaps: withGap(walk)}
  }, start)
  return {pairs: walked.pairs, gaps: withGap(walked)}
}

function withGap(walk: Walk): readonly Gap[] {
  if (walk.from === walk.gapFrom || walk.to === walk.gapTo) return walk.gaps
  return [...walk.gaps, {from: walk.gapFrom, fromEnd: walk.from, to: walk.gapTo, toEnd: walk.to}]
}

function inside(root: string, file: string): boolean {
  const path = relative(root, file)
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

function readStamps(input: {
  readonly parsed: Parsed
  readonly disk: Disk | null
  readonly carried: Readonly<Record<number, string>>
  readonly relativePath: string
  readonly code: string
}): Stamp[] {
  const {parsed, disk, carried, relativePath, code} = input
  return parsed.openings.flatMap((node, index): Stamp[] => {
    const site = calledComponent(node, parsed.imported)
    if (!hostElement(node.name) && !site) return []
    if (!site && readAttribute(node, KEY_ATTRIBUTE) !== undefined) return [{index, node, key: null, site}]
    const key =
      literalKey(disk?.openings[index]) ?? carried[index] ?? mintKey({relativePath, index, text: disk?.text ?? code})
    return [{index, node, key, site}]
  })
}

function refArgument(input: {
  readonly code: string
  readonly value: Expression | null
  readonly assignable: readonly string[]
}): string {
  const {code, value, assignable} = input
  if (value === null) return 'undefined, undefined'
  const text = code.slice(value.start, value.end)
  const assigns = value.type === 'MemberExpression' || (value.type === 'Identifier' && assignable.includes(value.name))
  return assigns ? `${text}, (node) => { ${text} = node }` : `${text}, undefined`
}

function stampSite(input: {
  readonly magic: MagicString
  readonly code: string
  readonly node: JSXOpeningElement
  readonly key: string
  readonly site: string
  readonly assignable: readonly string[]
  readonly functionRefs: boolean
}): boolean {
  const {magic, code, node, key, site, assignable} = input
  const ref = readAttribute(node, REF)
  const value = ref?.value ?? null
  if (value !== null && value.type !== 'JSXExpressionContainer') return false
  const expression = value === null || value.expression.type === 'JSXEmptyExpression' ? null : value.expression
  const named = `${JSON.stringify(key)}, ${JSON.stringify(site)}`
  if (ref === undefined && !input.functionRefs) {
    const tag = code.slice(node.name.start, node.name.end)
    magic.appendLeft(nameEnd(node), ` {...${STAMP_PROPS_FUNCTION}(${tag}, ${named})}`)
    return true
  }
  const call = `${STAMP_FUNCTION}(${named}, ${refArgument({code, value: expression, assignable})})`
  if (ref === undefined) magic.appendLeft(nameEnd(node), ` ${REF}={${call}}`)
  else magic.overwrite(ref.start, ref.end, `${REF}={${call}}`)
  return true
}

export function functionRefs(react: string | null): boolean {
  const major = Number.parseInt(react ?? '', 10)
  return Number.isNaN(major) || major >= 19
}

export function readKeys(input: {
  readonly before: KeyedFile | undefined
  readonly root: string
  readonly file: string
  readonly code: string
  readonly parsed: Parsed
  readonly disk: Disk | null
}): Keys {
  const {root, file, code, parsed, disk} = input
  const relativePath = inside(root, file) ? relative(root, file) : file
  const now = disk === null ? [] : readOpenings(disk.text, disk.openings)
  const stamps = readStamps({parsed, disk, carried: carriedKeys(input.before, now), relativePath, code})
  const diskStarts = disk === null ? [] : lineStarts(disk.text)
  const keyed: KeyedFile | null =
    disk === null || stamps.length === 0
      ? null
      : {
          relative: relativePath,
          openings: now,
          keys: now.map((_opening, index) => stamps.find((stamp) => stamp.index === index)?.key ?? null),
          places: disk.openings.map((node) => placeAt(diskStarts, node.start)),
        }
  return {relativePath, stamps, keyed}
}

export function stampModule(input: {
  readonly before: KeyedFile | undefined
  readonly root: string
  readonly file: string
  readonly code: string
  readonly parsed: Parsed
  readonly disk: Disk | null
  readonly functionRefs: boolean
}): Stamped {
  const {file, code, parsed, disk} = input
  const {relativePath, stamps, keyed} = readKeys(input)
  if (stamps.length === 0) return {output: null, keyed: null}
  const diskStarts = disk === null ? [] : lineStarts(disk.text)
  const minted = stamps.filter((stamp) => stamp.key !== null)
  if (minted.length === 0) return {output: null, keyed}
  const starts = lineStarts(code)
  const magic = new MagicString(code)
  const stamped = minted.map((stamp) => {
    const key = stamp.key ?? ''
    if (!stamp.site) {
      magic.appendLeft(insertAt(stamp.node), ` ${KEY_ATTRIBUTE}=${JSON.stringify(key)}`)
      return false
    }
    const placed = disk?.openings[stamp.index]
    const line = placed === undefined ? placeAt(starts, stamp.node.start).line : placeAt(diskStarts, placed.start).line
    const site = `${relativePath}:${line}`
    magic.appendLeft(nameEnd(stamp.node), ` ${SITE_ATTRIBUTE}=${JSON.stringify(site)}`)
    return stampSite({
      magic,
      code,
      node: stamp.node,
      key,
      site,
      assignable: parsed.assignable,
      functionRefs: input.functionRefs,
    })
  })
  if (stamped.some(Boolean))
    magic.appendLeft(
      parsed.importAt,
      `${parsed.importAt === 0 ? '' : '\n'}import {${STAMP_FUNCTION}, ${STAMP_PROPS_FUNCTION}} from '${STAMP_MODULE}'\n`,
    )
  return {output: {code: magic.toString(), map: magic.generateMap({source: file, hires: true})}, keyed}
}

export function keySources(files: KeyFiles): Readonly<Record<string, string>> {
  return Object.fromEntries(
    Object.values(files).flatMap((file) =>
      file.keys.flatMap((key, index) => {
        const place = file.places[index]
        return key === null || place === undefined ? [] : [[key, `${file.relative}:${place.line}:${place.column}`]]
      }),
    ),
  )
}

export function filledSources(live: Live, sources: Readonly<Record<string, string>>): Live {
  const source = live.source ?? (live.key === null ? null : (sources[live.key] ?? null))
  return {...live, source, children: live.children.map((child) => filledSources(child, sources))}
}
