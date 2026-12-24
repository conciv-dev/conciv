import {parseAst} from 'rolldown/parseAst'
import {pageHalf} from './compile.js'
import type {Lang} from './lang.js'
import {PAGE_HOOKS_GLOBAL} from './page-global.js'

export type Range = {readonly start: number; readonly end: number}

type AstNode = {readonly type: string; readonly [key: string]: unknown}

const FUNCTIONS: readonly string[] = ['ArrowFunctionExpression', 'FunctionDeclaration', 'FunctionExpression']

function isAstNode(value: unknown): value is AstNode {
  if (typeof value !== 'object' || value === null) return false
  const type: unknown = Reflect.get(value, 'type')

  return typeof type === 'string'
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

function readName(value: unknown): string | undefined {
  if (!isAstNode(value)) return undefined
  const name: unknown = value.name

  return typeof name === 'string' ? name : undefined
}

function readRange(node: AstNode): Range | undefined {
  const start: unknown = node.start
  const end: unknown = node.end

  return typeof start === 'number' && typeof end === 'number' ? {start, end} : undefined
}

function parsedDefinition(code: string, lang: Lang) {
  const program = parseAst(code, {lang}, `definition.${lang}`)
  const named = (callee: Callee) => calleeName(callee) === 'define'

  return {program, defined: program.body.map((statement) => definedObject(statement, named)).find((object) => object)}
}

type Statement = ReturnType<typeof parseAst>['body'][number]

type Declared = Extract<Statement, {type: 'ExportDefaultDeclaration'}>['declaration']

type Callee = Extract<Declared, {type: 'CallExpression'}>['callee']

function calleeName(callee: Callee): string {
  if (callee.type === 'Identifier') return callee.name
  if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') return callee.property.name

  return ''
}

function definedObject(statement: Statement, isDefine: (callee: Callee) => boolean) {
  const declared: readonly (Declared | null | undefined)[] =
    statement.type === 'VariableDeclaration'
      ? statement.declarations.map((declarator) => declarator.init)
      : [statement.type === 'ExportDefaultDeclaration' ? statement.declaration : undefined]
  const call = declared.find((init) => init?.type === 'CallExpression' && isDefine(init.callee))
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

const ENGINE_PACKAGE = /^@conciv\/backend-plugin-api([/]|$)/u

const ENGINE_NAMESPACE = 'Plugin'

const DEFINE = 'define'

type Defines = {readonly direct: ReadonlySet<string>; readonly namespaces: ReadonlySet<string>}

export type EngineId = {readonly id?: string; readonly problem?: string}

function fromEngine(statement: AstNode): boolean {
  if (statement.type !== 'ImportDeclaration') return false

  const source = isAstNode(statement.source) ? statement.source.value : undefined

  return typeof source === 'string' && ENGINE_PACKAGE.test(source)
}

function definedBy(specifier: unknown): {readonly local: string; readonly namespace: boolean} | undefined {
  if (!isAstNode(specifier)) return undefined

  const local = readName(specifier.local)

  if (local === undefined) return undefined
  if (specifier.type === 'ImportNamespaceSpecifier') return {local, namespace: true}
  if (specifier.type !== 'ImportSpecifier') return undefined

  const imported = readName(specifier.imported)

  if (imported === ENGINE_NAMESPACE) return {local, namespace: true}

  return imported === DEFINE ? {local, namespace: false} : undefined
}

function importedDefines(body: unknown): Defines {
  const direct = new Set<string>()
  const namespaces = new Set<string>()

  for (const statement of asArray(body)) {
    if (!isAstNode(statement) || !fromEngine(statement)) continue

    for (const specifier of asArray(statement.specifiers)) {
      const defined = definedBy(specifier)

      if (defined !== undefined) (defined.namespace ? namespaces : direct).add(defined.local)
    }
  }

  return {direct, namespaces}
}

function isEngineDefine(callee: Callee, defines: Defines): boolean {
  if (callee.type === 'Identifier') return defines.direct.has(callee.name)
  if (callee.type !== 'MemberExpression' || callee.computed) return false
  if (callee.property.type !== 'Identifier' || callee.property.name !== DEFINE) return false

  return callee.object.type === 'Identifier' && defines.namespaces.has(callee.object.name)
}

export function declaredId(code: string, lang: Lang): EngineId {
  const program = parseAst(code, {lang}, `definition.${lang}`)
  const defines = importedDefines(program.body)

  if (defines.direct.size === 0 && defines.namespaces.size === 0) return {}

  const defined = program.body
    .map((statement) => definedObject(statement, (callee) => isEngineDefine(callee, defines)))
    .find((object) => object)

  if (defined === undefined) return {}

  const property = propertyNamed(defined, 'id')

  if (property?.value.type === 'Literal' && typeof property.value.value === 'string') return {id: property.value.value}

  return {
    problem: `declares a plugin's engine part whose id the build cannot read, so write it there as a string literal`,
  }
}

const MARKER = 'defineBundlerHook'

const HOOKS_KEY = 'hooks'

const REGISTRATIONS: readonly string[] = ['inject', 'transform', 'resolveId', 'load']

type Hooks = {readonly property: AstNode; readonly declaration: AstNode; readonly injected: readonly AstNode[]}

type Read = {readonly hooks?: Hooks; readonly problem?: string}

function markerName(body: unknown): string | undefined {
  for (const statement of asArray(body)) {
    if (!isAstNode(statement) || statement.type !== 'ImportDeclaration') continue

    for (const specifier of asArray(statement.specifiers)) {
      if (!isAstNode(specifier) || specifier.type !== 'ImportSpecifier') continue
      if (readName(specifier.imported) === MARKER) return readName(specifier.local) ?? MARKER
    }
  }

  return undefined
}

function walk(node: unknown, visit: (node: AstNode) => void): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit)

    return
  }

  if (!isAstNode(node)) return

  visit(node)
  for (const child of Object.values(node)) walk(child, visit)
}

function readSource(code: string, node: AstNode): string | undefined {
  const range = readRange(node)

  return range === undefined ? undefined : code.slice(range.start, range.end)
}

function excerpt(code: string, node: AstNode): string {
  const source = (readSource(code, node) ?? '').split('\n')[0]?.trim() ?? ''

  return source.length > 80 ? `${source.slice(0, 80)}…` : source
}

function registeredOn(node: unknown, named: string): string | undefined {
  if (!isAstNode(node) || node.type !== 'CallExpression') return undefined

  const callee = node.callee

  if (!isAstNode(callee) || callee.type !== 'MemberExpression' || callee.computed === true) return undefined
  if (readName(callee.object) !== named) return undefined

  const method = readName(callee.property)

  return method !== undefined && REGISTRATIONS.includes(method) ? method : undefined
}

function registeredCalls(code: string, body: AstNode, named: string): readonly AstNode[] | string {
  if (body.type !== 'BlockStatement')
    return registeredOn(body, named) === undefined ? unregistered(code, body, named) : [body]

  const calls: AstNode[] = []

  for (const statement of asArray(body.body)) {
    if (!isAstNode(statement)) continue

    const call = statement.type === 'ExpressionStatement' ? statement.expression : undefined

    if (!isAstNode(call) || registeredOn(call, named) === undefined) return unregistered(code, statement, named)

    calls.push(call)
  }

  return calls
}

function unregistered(code: string, node: AstNode, named: string): string {
  return `the function handed to ${MARKER} may only register its hooks, one call per statement (${REGISTRATIONS.map(
    (method) => `${named}.${method}(...)`,
  ).join(', ')}), so the build can prove what runs on the page: it found \`${excerpt(code, node)}\``
}

function strayInject(code: string, body: AstNode, named: string, calls: readonly AstNode[]): string | undefined {
  const registered = new Set(calls)
  let stray: AstNode | undefined

  walk(body, (node) => {
    if (registeredOn(node, named) !== 'inject' || registered.has(node)) return

    stray ??= node
  })

  return stray === undefined
    ? undefined
    : `every ${named}.inject of ${MARKER} must stand as its own statement in the declaration body, so the build can prove it runs: it found \`${excerpt(code, stray)}\``
}

function readInjected(code: string, property: AstNode): Read {
  const declaration = asArray(isAstNode(property.value) ? property.value.arguments : [])[0]

  if (!isAstNode(declaration) || !FUNCTIONS.includes(declaration.type))
    return {problem: `the hooks handed to ${MARKER} must be written there as a function`}

  const param = asArray(declaration.params)[0]
  const named = isAstNode(param) && param.type === 'Identifier' ? readName(param) : undefined
  const body = declaration.body

  if (named === undefined)
    return {problem: `the function handed to ${MARKER} must take its context as one named parameter`}
  if (!isAstNode(body)) return {problem: `the function handed to ${MARKER} must be written there with a body`}

  const calls = registeredCalls(code, body, named)

  if (typeof calls === 'string') return {problem: calls}

  const stray = strayInject(code, body, named, calls)

  if (stray !== undefined) return {problem: stray}

  const injected: AstNode[] = []

  for (const call of calls) {
    if (registeredOn(call, named) !== 'inject') continue

    const argument = asArray(call.arguments)[0]

    if (!isAstNode(argument) || !FUNCTIONS.includes(argument.type))
      return {
        problem: `${named}.inject must be handed a function written there, because the build lifts it into the page: it found \`${excerpt(code, call)}\``,
      }

    injected.push(argument)
  }

  return {hooks: {property, declaration, injected}}
}

function markedProperty(defined: Defined, marker: string): AstNode | undefined {
  for (const property of asArray(defined.properties)) {
    if (!isAstNode(property) || property.type !== 'Property') continue

    const call = property.value

    if (isAstNode(call) && call.type === 'CallExpression' && readName(call.callee) === marker) return property
  }

  return undefined
}

function enforceProblem(code: string, defined: Defined): string | undefined {
  const enforce = propertyNamed(defined, 'enforce')

  if (enforce === undefined) return undefined
  if (enforce.value.type === 'Literal' && typeof enforce.value.value === 'string') return undefined

  return `the enforce of a definition that declares ${HOOKS_KEY} must be written there as a string, because the page reads it out of the half the build emits: it found \`${code.slice(enforce.value.start, enforce.value.end)}\``
}

function readHooks(code: string, lang: Lang): Read {
  const {program, defined} = parsedDefinition(code, lang)
  const marker = markerName(program.body)
  const property = defined === undefined || marker === undefined ? undefined : markedProperty(defined, marker)

  if (defined === undefined || property === undefined) return {}

  const key = readName(property.key) ?? 'a key the build cannot read'

  if (key !== HOOKS_KEY)
    return {
      problem: `${MARKER} declares a plugin's bundler side, which the build splits out of ${HOOKS_KEY}, so it cannot be declared as ${key}`,
    }

  const enforce = enforceProblem(code, defined)

  return enforce === undefined ? readInjected(code, property) : {problem: enforce}
}

export function hooksProblem(code: string, lang: Lang): string | undefined {
  return readHooks(code, lang).problem
}

export function declaresBundlerHook(code: string, lang: Lang): boolean {
  const {program, defined} = parsedDefinition(code, lang)
  const marker = markerName(program.body)

  return defined !== undefined && marker !== undefined && markedProperty(defined, marker) !== undefined
}

export function splitSetup(code: string, lang: Lang): Range | undefined {
  const {defined} = parsedDefinition(code, lang)

  if (defined === undefined) return undefined

  return propertyNamed(defined, 'setup')
}

type Injected = {
  readonly program: ReturnType<typeof parsedDefinition>['program']
  readonly declared: string
  readonly functions: readonly string[]
  readonly nodes: readonly AstNode[]
}

function injectedParts(code: string, lang: Lang): Injected | undefined {
  const {program, defined} = parsedDefinition(code, lang)
  const {hooks} = readHooks(code, lang)

  if (defined === undefined || hooks === undefined || hooks.injected.length === 0) return undefined

  const functions = hooks.injected.map((node) => readSource(code, node)).filter((source) => source !== undefined)

  if (functions.length !== hooks.injected.length) return undefined

  const enforce = propertyNamed(defined, 'enforce')

  return {
    program,
    declared: enforce === undefined ? '' : `enforce: ${code.slice(enforce.value.start, enforce.value.end)}, `,
    functions,
    nodes: hooks.injected,
  }
}

function installedDefinition(parts: Injected, options: {readonly id: string; readonly exported: boolean}): string[] {
  const key = JSON.stringify(options.id)

  return [
    `${options.exported ? 'export ' : ''}const definition = {${parts.declared}injected: [${parts.functions.join(', ')}]}`,
    '',
    `if (typeof document !== 'undefined') {`,
    `  const hooks = (window.${PAGE_HOOKS_GLOBAL} ??= {})`,
    `  const record = (hooks[${key}] ??= {})`,
    '  const write = (level) => (fields) => void (record.logs ??= []).push({level, ...fields})',
    `  const ctx = {id: ${key}, log: {error: write('error'), warn: write('warn'), info: write('info')}}`,
    '',
    '  try {',
    '    for (const inject of definition.injected) inject(ctx)',
    '  } catch (error) {',
    '    record.error = error',
    '  }',
    '}',
    '',
  ]
}

export function pageHooksSource(
  code: string,
  options: {readonly lang: Lang; readonly id: string; readonly exported?: boolean},
): string | undefined {
  const parts = injectedParts(code, options.lang)

  if (parts === undefined) return undefined

  return pageHalf({
    code,
    lang: options.lang,
    lifted: installedDefinition(parts, {id: options.id, exported: options.exported === true}).join('\n'),
  })
}

export function bundlerHooksSource(code: string, lang: Lang): string | undefined {
  const {hooks} = readHooks(code, lang)
  const declaration = hooks === undefined ? undefined : readSource(code, hooks.declaration)

  if (declaration === undefined) return undefined

  return pageHalf({code, lang, lifted: `export default ${declaration}`})
}

export function injectsOnPage(code: string, lang: Lang): boolean {
  return (readHooks(code, lang).hooks?.injected.length ?? 0) > 0
}
