import {parseAst} from 'vite'
import {PAGE_HOOKS_GLOBAL} from './page-hooks.js'

export type Lang = 'js' | 'jsx' | 'ts' | 'tsx'

export type Range = {readonly start: number; readonly end: number}

type AstNode = {readonly type: string; readonly [key: string]: unknown}

type Scope = Set<string>

type Binding = {readonly range: Range; readonly dependencies: ReadonlySet<string>}

const FUNCTIONS: readonly string[] = ['ArrowFunctionExpression', 'FunctionDeclaration', 'FunctionExpression']

const DECLARATIONS: readonly string[] = ['FunctionDeclaration', 'ClassDeclaration']

const UNREFERENCED: readonly string[] = [
  'start',
  'end',
  'type',
  'label',
  'typeAnnotation',
  'returnType',
  'typeParameters',
]

const SPECIFIERS: readonly string[] = [
  'ImportSpecifier',
  'ImportDefaultSpecifier',
  'ImportNamespaceSpecifier',
  'ExportSpecifier',
]

function isAstNode(value: unknown): value is AstNode {
  if (typeof value !== 'object' || value === null) return false
  const type: unknown = Reflect.get(value, 'type')

  return typeof type === 'string'
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

function nameOf(value: unknown): string | undefined {
  if (!isAstNode(value)) return undefined
  const name: unknown = value.name

  return typeof name === 'string' ? name : undefined
}

function rangeOf(node: AstNode): Range | undefined {
  const start: unknown = node.start
  const end: unknown = node.end

  return typeof start === 'number' && typeof end === 'number' ? {start, end} : undefined
}

function patternNames(node: unknown, into: Scope): void {
  if (!isAstNode(node)) return

  const named = node.type === 'Identifier' ? nameOf(node) : undefined

  if (named !== undefined) return void into.add(named)
  if (node.type === 'AssignmentPattern') return patternNames(node.left, into)
  if (node.type === 'RestElement') return patternNames(node.argument, into)
  if (node.type === 'Property') return patternNames(node.value, into)

  for (const child of [...asArray(node.properties), ...asArray(node.elements)]) patternNames(child, into)
}

function declaredNames(statement: AstNode, into: Scope): void {
  const declared = isAstNode(statement.declaration) ? statement.declaration : statement

  if (declared.type === 'VariableDeclaration')
    for (const declarator of asArray(declared.declarations))
      if (isAstNode(declarator)) patternNames(declarator.id, into)

  if (DECLARATIONS.includes(declared.type)) patternNames(declared.id, into)

  for (const specifier of asArray(declared.specifiers)) if (isAstNode(specifier)) patternNames(specifier.local, into)
}

function blockBindings(body: unknown, into: Scope): void {
  for (const statement of asArray(body)) if (isAstNode(statement)) declaredNames(statement, into)
}

function unreferenced(parent: AstNode, key: string): boolean {
  if (UNREFERENCED.includes(key) || SPECIFIERS.includes(parent.type)) return true
  if (key !== 'property' && key !== 'key') return false

  return parent.computed !== true
}

function nestedScope(node: AstNode): Scope | undefined {
  if (node.type === 'BlockStatement') {
    const block: Scope = new Set()

    blockBindings(node.body, block)

    return block
  }

  if (!FUNCTIONS.includes(node.type) && node.type !== 'CatchClause') return undefined

  const scope: Scope = new Set()

  for (const param of asArray(node.params)) patternNames(param, scope)
  patternNames(node.param, scope)
  patternNames(node.id, scope)
  if (isAstNode(node.body) && node.body.type === 'BlockStatement') blockBindings(node.body.body, scope)

  return scope
}

function references(node: unknown, scopes: readonly Scope[], found: Set<string>): void {
  if (Array.isArray(node)) {
    for (const item of node) references(item, scopes, found)

    return
  }

  if (!isAstNode(node)) return

  const named = node.type === 'Identifier' || node.type === 'JSXIdentifier' ? nameOf(node) : undefined

  if (named !== undefined) {
    if (!scopes.some((scope) => scope.has(named))) found.add(named)

    return
  }

  const scope = nestedScope(node)

  if (scope !== undefined) return descend(node, [...scopes, scope], found)

  if (node.type === 'VariableDeclarator') {
    patternNames(node.id, scopes[scopes.length - 1] ?? new Set())

    return references(node.init, scopes, found)
  }

  descend(node, scopes, found)
}

function descend(node: AstNode, scopes: readonly Scope[], found: Set<string>): void {
  for (const [key, child] of Object.entries(node)) if (!unreferenced(node, key)) references(child, scopes, found)
}

function moduleBindings(body: unknown): ReadonlyMap<string, Binding> {
  const bindings = new Map<string, Binding>()
  const names = new Set<string>()

  for (const statement of asArray(body)) if (isAstNode(statement)) declaredNames(statement, names)

  for (const statement of asArray(body)) {
    if (!isAstNode(statement)) continue
    const range = rangeOf(statement)
    const bound: Scope = new Set()

    declaredNames(statement, bound)
    if (range === undefined || bound.size === 0) continue

    const referenced = new Set<string>()

    references(statement, [new Set()], referenced)
    const dependencies = new Set([...referenced].filter((name) => names.has(name) && !bound.has(name)))

    for (const name of bound) bindings.set(name, {range, dependencies})
  }

  return bindings
}

function expanded(referenced: Iterable<string>, bindings: ReadonlyMap<string, Binding>): ReadonlySet<string> {
  const kept = new Set<string>()
  const queue = [...referenced]

  while (queue.length > 0) {
    const name = queue.pop()

    if (name === undefined || kept.has(name)) continue

    kept.add(name)
    for (const dependency of bindings.get(name)?.dependencies ?? []) queue.push(dependency)
  }

  return kept
}

function keptSource(code: string, kept: ReadonlySet<string>, bindings: ReadonlyMap<string, Binding>): string[] {
  const ranges = new Map<number, Range>()

  for (const name of kept) {
    const range = bindings.get(name)?.range

    if (range !== undefined) ranges.set(range.start, range)
  }

  return [...ranges.values()]
    .sort((one, other) => one.start - other.start)
    .map((range) => code.slice(range.start, range.end))
}

function parsedDefinition(code: string, lang: Lang) {
  const program = parseAst(code, {lang}, `definition.${lang}`)

  return {program, defined: program.body.map(definedObject).find((object) => object)}
}

type Statement = ReturnType<typeof parseAst>['body'][number]

type Declared = Extract<Statement, {type: 'ExportDefaultDeclaration'}>['declaration']

type Callee = Extract<Declared, {type: 'CallExpression'}>['callee']

function calleeName(callee: Callee): string {
  if (callee.type === 'Identifier') return callee.name
  if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') return callee.property.name

  return ''
}

function definedObject(statement: Statement) {
  const declared: readonly (Declared | null | undefined)[] =
    statement.type === 'VariableDeclaration'
      ? statement.declarations.map((declarator) => declarator.init)
      : [statement.type === 'ExportDefaultDeclaration' ? statement.declaration : undefined]
  const call = declared.find((init) => init?.type === 'CallExpression' && calleeName(init.callee) === 'define')
  const defined = call?.type === 'CallExpression' ? call.arguments[0] : undefined

  return defined?.type === 'ObjectExpression' ? defined : undefined
}

type Defined = NonNullable<ReturnType<typeof definedObject>>

function propertyNamed(defined: Defined, name: string) {
  const property = defined.properties.find(
    (candidate) => candidate.type === 'Property' && candidate.key.type === 'Identifier' && candidate.key.name === name,
  )

  return property?.type === 'Property' ? property : undefined
}

export function declaredId(code: string, lang: Lang): string | undefined {
  const {defined} = parsedDefinition(code, lang)
  const property = defined === undefined ? undefined : propertyNamed(defined, 'id')

  return property?.value.type === 'Literal' && typeof property.value.value === 'string'
    ? property.value.value
    : undefined
}

export function splitSetup(code: string, lang: Lang): Range | undefined {
  const {defined} = parsedDefinition(code, lang)

  if (defined === undefined || propertyNamed(defined, 'beforeRegister') === undefined) return undefined

  return propertyNamed(defined, 'setup')
}

export function pageHooksSource(code: string, lang: Lang, id: string): string | undefined {
  const {program, defined} = parsedDefinition(code, lang)

  if (defined === undefined) return undefined

  const before = propertyNamed(defined, 'beforeRegister')

  if (before === undefined || !isAstNode(before.value)) return undefined

  const bindings = moduleBindings(program.body)
  const referenced = new Set<string>()

  references(before.value, [new Set()], referenced)

  const hooks = code.slice(before.value.start, before.value.end)
  const enforce = propertyNamed(defined, 'enforce')
  const declared = enforce === undefined ? '' : `enforce: ${code.slice(enforce.value.start, enforce.value.end)}, `
  const key = JSON.stringify(id)

  return [
    ...keptSource(code, expanded(referenced, bindings), bindings),
    '',
    `export const definition = {${declared}beforeRegister: ${hooks}}`,
    '',
    `if (typeof document !== 'undefined') {`,
    `  const hooks = (window.${PAGE_HOOKS_GLOBAL} ??= {})`,
    '',
    '  try {',
    '    definition.beforeRegister({})',
    `    hooks[${key}] = {}`,
    '  } catch (error) {',
    `    hooks[${key}] = {error}`,
    '  }',
    '}',
    '',
  ].join('\n')
}
