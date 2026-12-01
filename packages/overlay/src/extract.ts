import {
  parseSync,
  type ArrayExpressionElement,
  type ExportNamedDeclaration,
  type Expression,
  type ImportDeclaration,
  type ImportDeclarationSpecifier,
  type ObjectPropertyKind,
  type OxcError,
  type Program,
  type TSTypeAnnotation,
  type VariableDeclaration,
} from 'oxc-parser'
import {COMPILE_MAX_ERRORS, OVERLAY_SOURCE_MAX_BYTES, type CompileError} from './compile-types.js'
import {indexPath, keyPath, ROOT_PATH} from './paths.js'
import {guardSource, locateOffset} from './source-guard.js'

export type Extracted = {ok: true; value: unknown} | {ok: false; errors: CompileError[]}

type ModuleShape = {errors: CompileError[]; init: Expression | undefined}

type ParsedModule = {ok: true; program: Program} | {ok: false; errors: CompileError[]}

type ExportForm = {problem: string} | {init: Expression}

const MAX_SYNTAX_ERRORS = 5
const OVERLAY_MODULE = '@internal/overlay'
const EXPORT_FORM = 'the export must be exactly `export const overlay: Overlay = <literal>`'
const DESCRIPTIONS: Record<string, string> = {
  Identifier: 'an identifier',
  CallExpression: 'a call',
  NewExpression: 'a call',
  MemberExpression: 'a member access',
  ParenthesizedExpression: 'parentheses',
  TSAsExpression: 'a type assertion',
  TSSatisfiesExpression: 'a satisfies expression',
  TaggedTemplateExpression: 'a tagged template',
  ArrowFunctionExpression: 'a function',
  FunctionExpression: 'a function',
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

function failed(errors: CompileError[]): Extracted {
  return {ok: false, errors: errors.slice(0, COMPILE_MAX_ERRORS)}
}

function addError(errors: CompileError[], path: string, code: CompileError['code'], message: string): void {
  if (errors.length < COMPILE_MAX_ERRORS) errors.push({path, code, message})
}

function describeSyntaxError(source: string, error: OxcError): CompileError {
  const [label] = error.labels
  const where = label ? ` at ${locateOffset(source, label.start)}` : ''
  return {path: 'program', code: 'not-literal', message: `syntax error: ${error.message}${where}`}
}

function parseModule(source: string): ParsedModule {
  try {
    const result = parseSync('overlay.ts', source, {lang: 'ts', sourceType: 'module', astType: 'ts'})
    if (result.errors.length > 0)
      return {
        ok: false,
        errors: result.errors.slice(0, MAX_SYNTAX_ERRORS).map((error) => describeSyntaxError(source, error)),
      }
    return {ok: true, program: result.program}
  } catch {
    return {ok: false, errors: [{path: 'program', code: 'not-literal', message: 'the parser rejected the source'}]}
  }
}

function describeNode(type: string): string {
  return DESCRIPTIONS[type] ?? type
}

function describeScalar(value: unknown): string {
  if (value === null) return 'null'
  return typeof value === 'bigint' ? 'a bigint' : 'a regular expression'
}

function readScalar(value: unknown, path: string, errors: CompileError[]): unknown {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value
  addError(errors, path, 'not-literal', `${describeScalar(value)} is not an allowed literal`)
  return undefined
}

function readTemplate(
  node: Extract<Expression, {type: 'TemplateLiteral'}>,
  path: string,
  errors: CompileError[],
): unknown {
  const [quasi] = node.quasis
  if (node.expressions.length > 0 || quasi?.value.cooked == null) {
    addError(errors, path, 'not-literal', 'a template literal may not contain substitutions')
    return undefined
  }
  return quasi.value.cooked
}

function readNegative(
  node: Extract<Expression, {type: 'UnaryExpression'}>,
  path: string,
  errors: CompileError[],
): unknown {
  const {argument} = node
  if (node.operator === '-' && argument.type === 'Literal' && typeof argument.value === 'number') return -argument.value
  addError(errors, path, 'not-literal', `the operator ${node.operator} is not a literal`)
  return undefined
}

function readArray(
  node: Extract<Expression, {type: 'ArrayExpression'}>,
  path: string,
  errors: CompileError[],
): unknown[] {
  return node.elements.map((element, index) => readLiteral(element, indexPath(path, index), errors))
}

function readKey(property: Extract<ObjectPropertyKind, {type: 'Property'}>): string | undefined {
  const {key} = property
  if (property.computed) return undefined
  if (key.type === 'Identifier') return key.name
  return key.type === 'Literal' && typeof key.value === 'string' ? key.value : undefined
}

function readEntries(
  node: Extract<Expression, {type: 'ObjectExpression'}>,
  path: string,
  errors: CompileError[],
): [string, unknown][] {
  const entries: [string, unknown][] = []
  const seen = new Set<string>()
  for (const property of node.properties) {
    if (property.type !== 'Property') {
      addError(errors, path, 'not-literal', 'a spread is not a literal')
      continue
    }
    const key = readKey(property)
    if (key === undefined) {
      addError(errors, path, 'not-literal', 'object keys must be plain names or strings')
      continue
    }
    const child = keyPath(path, key)
    if (seen.has(key)) addError(errors, child, 'not-literal', `duplicate key ${key}`)
    seen.add(key)
    entries.push([key, readLiteral(property.value, child, errors)])
  }
  return entries
}

function readLiteral(node: ArrayExpressionElement, path: string, errors: CompileError[]): unknown {
  if (errors.length >= COMPILE_MAX_ERRORS) return undefined
  if (node === null) {
    addError(errors, path, 'not-literal', 'an array hole is not a literal')
    return undefined
  }
  if (node.type === 'Literal') return readScalar(node.value, path, errors)
  if (node.type === 'TemplateLiteral') return readTemplate(node, path, errors)
  if (node.type === 'UnaryExpression') return readNegative(node, path, errors)
  if (node.type === 'ArrayExpression') return readArray(node, path, errors)
  if (node.type === 'ObjectExpression') return Object.fromEntries(readEntries(node, path, errors))
  addError(errors, path, 'not-literal', `${describeNode(node.type)} is not a literal`)
  return undefined
}

function isOverlaySpecifier(specifier: ImportDeclarationSpecifier | undefined): boolean {
  return (
    specifier?.type === 'ImportSpecifier' &&
    specifier.imported.type === 'Identifier' &&
    specifier.imported.name === 'Overlay' &&
    specifier.local.name === 'Overlay'
  )
}

function describeImportProblem(node: ImportDeclaration): string | undefined {
  if (node.importKind !== 'type') return 'the import must be `import type`'
  if (node.source.value !== OVERLAY_MODULE) return `the import must come from '${OVERLAY_MODULE}'`
  if (node.attributes.length > 0 || node.phase !== null) return 'the import may not have attributes or a phase'
  if (node.specifiers.length !== 1 || !isOverlaySpecifier(node.specifiers[0]))
    return 'the import must be exactly {Overlay}'
  return undefined
}

function isOverlayAnnotation(annotation: TSTypeAnnotation | null | undefined): boolean {
  const type = annotation?.typeAnnotation
  return (
    type?.type === 'TSTypeReference' &&
    type.typeName.type === 'Identifier' &&
    type.typeName.name === 'Overlay' &&
    type.typeArguments === null
  )
}

function isOverlayDeclaration(declaration: VariableDeclaration): boolean {
  const id = declaration.declarations[0]?.id
  if (id?.type !== 'Identifier' || id.name !== 'overlay') return false
  return isOverlayAnnotation(id.typeAnnotation)
}

function hasConstShape(declaration: VariableDeclaration): boolean {
  return declaration.kind === 'const' && declaration.declarations.length === 1 && declaration.declare !== true
}

function readExport(node: ExportNamedDeclaration): ExportForm {
  const {declaration} = node
  if (declaration?.type !== 'VariableDeclaration' || node.source !== null || node.specifiers.length > 0) {
    return {problem: EXPORT_FORM}
  }
  const init = declaration.declarations[0]?.init
  if (!hasConstShape(declaration) || !isOverlayDeclaration(declaration) || !init) return {problem: EXPORT_FORM}
  return {init}
}

function readShape(body: Program['body']): ModuleShape {
  const errors: CompileError[] = []
  let imports = 0
  let init: Expression | undefined
  let exports = 0
  body.forEach((statement, index) => {
    const path = `program[${index}]`
    if (statement.type === 'ImportDeclaration') {
      imports += 1
      const problem = imports > 1 ? 'only one import is allowed' : describeImportProblem(statement)
      if (problem) addError(errors, path, 'bad-import', problem)
    } else if (statement.type === 'ExportNamedDeclaration') {
      exports += 1
      const form = readExport(statement)
      if ('problem' in form) addError(errors, path, 'bad-export', form.problem)
      else if (exports > 1) addError(errors, path, 'bad-export', 'only one export is allowed')
      else init = form.init
    } else if (statement.type === 'ExportDefaultDeclaration' || statement.type === 'ExportAllDeclaration') {
      exports += 1
      addError(errors, path, 'bad-export', EXPORT_FORM)
    } else {
      addError(errors, path, 'not-literal', 'only the one import and the one export are allowed')
    }
  })
  if (imports === 0)
    addError(
      errors,
      'program',
      'bad-import',
      "the source must start with `import type {Overlay} from '@internal/overlay'`",
    )
  if (exports === 0) addError(errors, 'program', 'bad-export', EXPORT_FORM)
  return {errors, init}
}

export function extractOverlayValue(source: string): Extracted {
  if (byteLength(source) > OVERLAY_SOURCE_MAX_BYTES) {
    return failed([{path: 'program', code: 'size', message: `the source exceeds ${OVERLAY_SOURCE_MAX_BYTES} bytes`}])
  }
  const blocked = guardSource(source)
  if (blocked) return failed([blocked])
  const parsed = parseModule(source)
  if (!parsed.ok) return failed(parsed.errors)
  const shape = readShape(parsed.program.body)
  const errors = [...shape.errors]
  const value = shape.init === undefined ? undefined : readLiteral(shape.init, ROOT_PATH, errors)
  return errors.length > 0 ? failed(errors) : {ok: true, value}
}
