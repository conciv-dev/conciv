export * as ParseModuleMachine from './parse-module-machine.js'
import {Visitor} from 'oxc-parser'
import type {
  Comment,
  Declaration,
  ExportDefaultDeclarationKind,
  Expression,
  JSXElementName,
  ModuleExportName,
  ParamPattern,
  Program,
  PropertyKey,
  Span,
  TSSignature,
  TSType,
  TSTypeName,
} from 'oxc-parser'
import type {PropSketch} from '../model/catalog.js'

export type PropsFact =
  | {readonly kind: 'members'; readonly members: readonly PropSketch[]}
  | {readonly kind: 'ref'; readonly name: string}
  | {readonly kind: 'unknown'}

export type ModuleBinding = {readonly local: string; readonly imported: string; readonly request: string}

export type ExportFact = {
  readonly name: string
  readonly local: string | null
  readonly request: string | null
  readonly imported: string | null
}

export type JsxUse = {
  readonly tag: string
  readonly start: number
  readonly end: number
  readonly line: number
  readonly text: string
}

export type LineSpan = {readonly start: number; readonly end: number}

export type ParsedModule = {
  readonly imports: readonly string[]
  readonly reexports: readonly string[]
  readonly bindings: readonly ModuleBinding[]
  readonly exports: readonly ExportFact[]
  readonly renders: readonly string[]
  readonly docs: Readonly<Record<string, string>>
  readonly props: Readonly<Record<string, PropsFact>>
  readonly lines: Readonly<Record<string, LineSpan>>
  readonly types: Readonly<Record<string, readonly PropSketch[]>>
  readonly elements: readonly JsxUse[]
  readonly title: string | null
}

type Marks = {
  readonly markup: readonly number[]
  readonly refs: readonly {readonly name: string; readonly at: number}[]
  readonly elements: readonly JsxUse[]
  readonly dynamic: readonly string[]
  readonly title: string | null
}

type Value = {readonly name: string; readonly statement: Span; readonly function: boolean; readonly props: PropsFact}

type TopLevel = {
  readonly values: readonly Value[]
  readonly types: readonly (readonly [string, readonly PropSketch[]])[]
}

type Statement = Program['body'][number]

type Tagged = {readonly tag: string; readonly start: number; readonly end: number; readonly opened: number}

const MARKUP_CALLS = ['createElement', 'h', 'jsx', 'jsxs', 'jsxDEV', '_jsx', '_jsxs']
const MARKUP_TAGS = ['html', 'svg']
const MARKUP_TYPE_SUFFIXES = ['Element', 'Component']
const DECLARATION_SUFFIXES = ['.d.ts', '.d.mts']
const DEFAULT_EXPORT = 'default'
const ALL_EXPORTS = '*'
const STAMP_PREFIX = 'data-conciv-'
const TITLE_KEY = 'title'
const SENTENCE_END = '. '

export function lookupOwn<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined
}

export function readModule(input: {
  readonly file: string
  readonly program: Program
  readonly comments: readonly Comment[]
  readonly source: string
}): ParsedModule {
  const {file, program, comments, source} = input
  const starts = lineStarts(source)
  const marks = collectMarks({
    program,
    source,
    starts,
    declarations: DECLARATION_SUFFIXES.some((suffix) => file.endsWith(suffix)),
  })
  const statements = program.body.flatMap((statement) => topLevel({statement, source}))
  const values = statements.flatMap((statement) => statement.values)
  const rendering = spread({
    values,
    marks,
    rendering: values.filter((value) => marked(value, marks)).map((value) => value.name),
  })
  const requested = program.body.flatMap((statement) => requests(statement))
  return {
    imports: [...requested.filter((request) => !request.reexport).map((request) => request.value), ...marks.dynamic],
    reexports: requested.filter((request) => request.reexport).map((request) => request.value),
    bindings: program.body.flatMap((statement) => bindings(statement)),
    exports: program.body.flatMap((statement) => exportFacts(statement)),
    renders: rendering,
    docs: Object.fromEntries(values.flatMap((value) => readDoc({value, comments, source}))),
    props: Object.fromEntries(values.map((value) => [value.name, value.props])),
    lines: Object.fromEntries(
      values.map((value) => [
        value.name,
        {start: lineAt(starts, value.statement.start), end: lineAt(starts, value.statement.end - 1)},
      ]),
    ),
    types: Object.fromEntries(statements.flatMap((statement) => statement.types)),
    elements: marks.elements,
    title: marks.title,
  }
}

function lineStarts(source: string): readonly number[] {
  return source
    .split('\n')
    .reduce<readonly number[]>((starts, line) => [...starts, (starts.at(-1) ?? 0) + line.length + 1], [0])
}

function lineAt(starts: readonly number[], offset: number): number {
  return starts.findLastIndex((start) => start <= offset) + 1
}

function collectMarks(input: {
  readonly program: Program
  readonly source: string
  readonly starts: readonly number[]
  readonly declarations: boolean
}): Marks {
  const markup: number[] = []
  const refs: {name: string; at: number}[] = []
  const dynamic: string[] = []
  const titles: string[] = []
  const tagged: Tagged[] = []
  const closings: Span[] = []
  const stamps: Span[] = []
  new Visitor({
    JSXElement: (node) => {
      markup.push(node.start)
      const tag = tagRoot(node.openingElement.name)
      if (tag !== null) tagged.push({tag, start: node.start, end: node.end, opened: node.openingElement.end})
    },
    JSXClosingElement: (node) => void closings.push(node),
    JSXAttribute: (node) => {
      if (node.name.type === 'JSXIdentifier' && node.name.name.startsWith(STAMP_PREFIX)) stamps.push(node)
    },
    JSXFragment: (node) => void markup.push(node.start),
    CallExpression: (node) => {
      if (MARKUP_CALLS.includes(calleeName(node.callee) ?? '')) markup.push(node.start)
    },
    TaggedTemplateExpression: (node) => {
      if (node.tag.type === 'Identifier' && MARKUP_TAGS.includes(node.tag.name)) markup.push(node.start)
    },
    TSTypeReference: (node) => {
      if (input.declarations && MARKUP_TYPE_SUFFIXES.some((suffix) => typeName(node.typeName).endsWith(suffix)))
        markup.push(node.start)
    },
    Identifier: (node) => void refs.push({name: node.name, at: node.start}),
    ImportExpression: (node) => {
      if (node.source.type === 'Literal' && typeof node.source.value === 'string') dynamic.push(node.source.value)
    },
    Property: (node) => {
      if (keyName(node.key) !== TITLE_KEY) return
      if (node.value.type === 'Literal' && typeof node.value.value === 'string') titles.push(node.value.value)
    },
  }).visit(input.program)
  const elements = tagged.map(({opened, ...element}) => ({
    ...element,
    line: lineAt(input.starts, element.start),
    text: usageText({
      source: input.source,
      element: {start: element.start, end: cutAt({element, opened, closings})},
      stamps,
    }),
  }))
  return {markup, refs, elements, dynamic, title: titles[0] ?? null}
}

function cutAt(input: {readonly element: Span; readonly opened: number; readonly closings: readonly Span[]}): number {
  const {element, opened, closings} = input
  const inside = closings.filter((closing) => closing.start >= opened && closing.end <= element.end)
  return Math.min(element.end, ...inside.map((closing) => closing.end))
}

function usageText(input: {readonly source: string; readonly element: Span; readonly stamps: readonly Span[]}): string {
  const {source, element} = input
  const inside = input.stamps.filter((stamp) => stamp.start >= element.start && stamp.end <= element.end)
  const pieces = [element.start, ...inside.flatMap((stamp) => [stamp.start, stamp.end]), element.end]
  const kept = pieces.flatMap((start, index) => (index % 2 === 0 ? [source.slice(start, pieces[index + 1])] : []))
  const joined = kept.map((piece, index) => (index === kept.length - 1 ? piece : piece.trimEnd())).join('')
  return [...joined]
    .map((char) => (char.trim() === '' ? ' ' : char))
    .join('')
    .split(' ')
    .filter(Boolean)
    .join(' ')
}

function topLevel(input: {readonly statement: Statement; readonly source: string}): TopLevel[] {
  const {statement, source} = input
  const declaration = readDeclaration(statement)
  if (declaration === null) return []
  if (declaration.type === 'TSTypeAliasDeclaration') {
    if (declaration.typeAnnotation.type !== 'TSTypeLiteral') return []
    return [{values: [], types: [[declaration.id.name, sketches(declaration.typeAnnotation.members, source)]]}]
  }
  if (declaration.type === 'TSInterfaceDeclaration')
    return [{values: [], types: [[declaration.id.name, sketches(declaration.body.body, source)]]}]
  if (declaration.type === 'VariableDeclaration') {
    const values = declaration.declarations.flatMap((declarator) =>
      declarator.id.type === 'Identifier'
        ? [variableValue({name: declarator.id.name, init: declarator.init, statement, source})]
        : [],
    )
    return [{values, types: []}]
  }
  return functionLevel({declaration, statement, source})
}

function functionLevel(input: {
  readonly declaration: Declaration | ExportDefaultDeclarationKind
  readonly statement: Span
  readonly source: string
}): TopLevel[] {
  const {declaration, statement, source} = input
  if (declaration.type === 'FunctionDeclaration' || declaration.type === 'TSDeclareFunction') {
    const name = declaration.id?.name ?? DEFAULT_EXPORT
    return [{values: [{name, statement, function: true, props: readProps(declaration.params, source)}], types: []}]
  }
  if (declaration.type === 'ClassDeclaration') {
    const name = declaration.id?.name ?? DEFAULT_EXPORT
    return [{values: [{name, statement, function: false, props: {kind: 'unknown'}}], types: []}]
  }
  if (declaration.type === 'ArrowFunctionExpression' || declaration.type === 'FunctionExpression') {
    const props = readProps(declaration.params, source)
    return [{values: [{name: DEFAULT_EXPORT, statement, function: true, props}], types: []}]
  }
  return []
}

function readDeclaration(statement: Statement): Declaration | ExportDefaultDeclarationKind | null {
  if (statement.type === 'ExportNamedDeclaration') return statement.declaration
  if (statement.type === 'ExportDefaultDeclaration') return statement.declaration
  if (
    statement.type === 'VariableDeclaration' ||
    statement.type === 'FunctionDeclaration' ||
    statement.type === 'TSDeclareFunction' ||
    statement.type === 'ClassDeclaration' ||
    statement.type === 'TSTypeAliasDeclaration' ||
    statement.type === 'TSInterfaceDeclaration'
  )
    return statement
  return null
}

function variableValue(input: {
  readonly name: string
  readonly init: Expression | null
  readonly statement: Span
  readonly source: string
}): Value {
  const {name, init, statement, source} = input
  if (init !== null && (init.type === 'ArrowFunctionExpression' || init.type === 'FunctionExpression'))
    return {name, statement, function: true, props: readProps(init.params, source)}
  return {name, statement, function: false, props: {kind: 'unknown'}}
}

function readProps(params: readonly ParamPattern[], source: string): PropsFact {
  const [first] = params
  if (first === undefined) return {kind: 'members', members: []}
  const annotated = paramType(first)
  if (annotated === null) return {kind: 'unknown'}
  if (annotated.type === 'TSTypeLiteral') return {kind: 'members', members: sketches(annotated.members, source)}
  if (
    annotated.type === 'TSTypeReference' &&
    annotated.typeName.type === 'Identifier' &&
    annotated.typeArguments === null
  )
    return {kind: 'ref', name: annotated.typeName.name}
  return {kind: 'unknown'}
}

function paramType(param: ParamPattern): TSType | null {
  if (param.type === 'Identifier' || param.type === 'ObjectPattern' || param.type === 'ArrayPattern')
    return param.typeAnnotation?.typeAnnotation ?? null
  return null
}

function sketches(members: readonly TSSignature[], source: string): PropSketch[] {
  return members.flatMap((member) => {
    if (member.type !== 'TSPropertySignature' || member.typeAnnotation === null) return []
    const name = keyName(member.key)
    if (name === null) return []
    const type = member.typeAnnotation.typeAnnotation
    return [{name, type: source.slice(type.start, type.end), required: !member.optional, values: literals(type)}]
  })
}

function literals(type: TSType): string[] {
  if (type.type === 'TSLiteralType' && type.literal.type === 'Literal') return [String(type.literal.value)]
  if (type.type !== 'TSUnionType') return []
  const members = type.types.map((member) => literals(member))
  return members.every((member) => member.length === 1) ? members.flat() : []
}

function spread(input: {
  readonly values: readonly Value[]
  readonly marks: Marks
  readonly rendering: readonly string[]
}): readonly string[] {
  const {values, marks, rendering} = input
  const added = values
    .filter((value) => !value.function && !rendering.includes(value.name))
    .filter((value) => marks.refs.some((ref) => within(ref.at, value.statement) && rendering.includes(ref.name)))
    .map((value) => value.name)
  return added.length === 0 ? rendering : spread({values, marks, rendering: [...rendering, ...added]})
}

function marked(value: Value, marks: Marks): boolean {
  return marks.markup.some((at) => within(at, value.statement))
}

function within(at: number, span: Span): boolean {
  return at >= span.start && at < span.end
}

function readDoc(input: {
  readonly value: Value
  readonly comments: readonly Comment[]
  readonly source: string
}): (readonly [string, string])[] {
  const {value, comments, source} = input
  const leading = comments.find(
    (comment) =>
      comment.type === 'Block' &&
      comment.value.startsWith('*') &&
      comment.end <= value.statement.start &&
      source.slice(comment.end, value.statement.start).trim() === '',
  )
  if (leading === undefined) return []
  const text = leading.value
    .split('\n')
    .map((line) => line.trim())
    .map((line) => (line.startsWith('*') ? line.slice(1).trim() : line))
    .filter((line) => line !== '')
    .join(' ')
  const stop = text.indexOf(SENTENCE_END)
  return text === '' ? [] : [[value.name, stop === -1 ? text : text.slice(0, stop + 1)]]
}

function requests(statement: Statement): {readonly value: string; readonly reexport: boolean}[] {
  if (statement.type === 'ImportDeclaration') {
    const typeOnly =
      statement.importKind === 'type' ||
      (statement.specifiers.length > 0 &&
        statement.specifiers.every(
          (specifier) => specifier.type === 'ImportSpecifier' && specifier.importKind === 'type',
        ))
    return typeOnly ? [] : [{value: statement.source.value, reexport: false}]
  }
  if (statement.type === 'ExportNamedDeclaration' && statement.source !== null && statement.exportKind !== 'type')
    return [{value: statement.source.value, reexport: true}]
  if (statement.type === 'ExportAllDeclaration' && statement.exportKind !== 'type')
    return [{value: statement.source.value, reexport: true}]
  return []
}

function bindings(statement: Statement): ModuleBinding[] {
  if (statement.type !== 'ImportDeclaration') return []
  return statement.specifiers.map((specifier) => ({
    local: specifier.local.name,
    imported: importedName(specifier),
    request: statement.source.value,
  }))
}

function importedName(specifier: Extract<Statement, {type: 'ImportDeclaration'}>['specifiers'][number]): string {
  if (specifier.type === 'ImportSpecifier') return exportName(specifier.imported)
  return specifier.type === 'ImportDefaultSpecifier' ? DEFAULT_EXPORT : ALL_EXPORTS
}

function exportFacts(statement: Statement): ExportFact[] {
  if (statement.type === 'ExportAllDeclaration') {
    if (statement.exportKind === 'type') return []
    const named = statement.exported !== null
    const name = statement.exported === null ? ALL_EXPORTS : exportName(statement.exported)
    return [{name, local: null, request: statement.source.value, imported: named ? ALL_EXPORTS : null}]
  }
  if (statement.type === 'ExportDefaultDeclaration')
    return [{name: DEFAULT_EXPORT, local: defaultLocal(statement.declaration), request: null, imported: null}]
  if (statement.type !== 'ExportNamedDeclaration') return []
  const declared = declaredNames(statement.declaration).map((name) => ({
    name,
    local: name,
    request: null,
    imported: null,
  }))
  const source = statement.source
  const listed = statement.specifiers
    .filter((specifier) => statement.exportKind !== 'type' && specifier.exportKind !== 'type')
    .map((specifier) =>
      source === null
        ? {name: exportName(specifier.exported), local: exportName(specifier.local), request: null, imported: null}
        : {
            name: exportName(specifier.exported),
            local: null,
            request: source.value,
            imported: exportName(specifier.local),
          },
    )
  return [...declared, ...listed]
}

function declaredNames(declaration: Declaration | null): string[] {
  if (declaration === null) return []
  if (declaration.type === 'VariableDeclaration')
    return declaration.declarations.flatMap((declarator) =>
      declarator.id.type === 'Identifier' ? [declarator.id.name] : [],
    )
  if (
    declaration.type === 'FunctionDeclaration' ||
    declaration.type === 'TSDeclareFunction' ||
    declaration.type === 'ClassDeclaration'
  )
    return declaration.id === null ? [] : [declaration.id.name]
  return []
}

function defaultLocal(declaration: ExportDefaultDeclarationKind): string {
  if (declaration.type === 'Identifier') return declaration.name
  if (
    (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') &&
    declaration.id !== null
  )
    return declaration.id.name
  return DEFAULT_EXPORT
}

function exportName(name: ModuleExportName): string {
  return name.type === 'Literal' ? name.value : name.name
}

function keyName(key: PropertyKey): string | null {
  if (key.type === 'Identifier') return key.name
  if (key.type === 'Literal' && typeof key.value === 'string') return key.value
  return null
}

function tagRoot(name: JSXElementName): string | null {
  if (name.type === 'JSXIdentifier') return name.name.at(0)?.toUpperCase() === name.name.at(0) ? name.name : null
  if (name.type === 'JSXMemberExpression') return tagRoot(name.object)
  return null
}

function calleeName(callee: Expression): string | null {
  if (callee.type === 'Identifier') return callee.name
  if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') return callee.property.name
  return null
}

function typeName(name: TSTypeName): string {
  if (name.type === 'Identifier') return name.name
  if (name.type === 'TSQualifiedName') return name.right.name
  return ''
}
